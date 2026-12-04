// What the menu bar items and the global shortcuts do. Everything ends in the recording
// HUD or the editor that already exist: nothing here records or opens files by itself.

import { readdir } from "node:fs/promises";
import path from "node:path";
import { app, type BrowserWindow, type MessageBoxOptions, screen, shell } from "electron";
import { FORK_CHANNELS } from "../../src/lib/fork/bridge";
import {
	commandAllowed,
	type RecorderCommand,
	type RecorderStatus,
	recorderPhase,
} from "../../src/lib/fork/recorder";
import { latestRecordingName } from "../../src/lib/fork/recordings";
import { bringToFront } from "../bringToFront";
import { forkT } from "./i18n";
import type { MenuBarActions, MenuBarData } from "./menuBarModel";
import { setNextPickerModes } from "./pickerModes";

const RECENT_PROJECT_LIMIT = 8;

/** What main.ts lends: its windows and its recording state. */
export interface ForkHost {
	productName: string;
	assetDir(): string;
	getMainWindow(): BrowserWindow | null;
	isEditorWindow(win: BrowserWindow): boolean;
	showMainWindow(): void;
	openEditor(): void;
	recordingState(): { recording: boolean; preparing: boolean; sourceName: string };
	hasUnsavedChanges(): boolean;
	showMessageBox(options: MessageBoxOptions): Promise<{ response: number }>;
	/** Upstream's own tray entries, shown at the end of the idle menu. */
	trayItems(): MenuBarData["extraItems"];
	showPermissions(): void;
}

interface ProjectDocument {
	project: { id: string; updatedAt: string };
	assets: { originalPath?: string }[];
}

/** What only registerIpcHandlers can provide, once it has run. */
export interface ForkServices {
	switchToHud(): void;
	openSourceSelector(): Promise<unknown>;
	systemPickerOwnsSources(): boolean;
	/** Selects a whole screen, if this platform lists screens itself. */
	selectScreen(displayId: string): Promise<boolean>;
	presets: {
		list(): Promise<{ id: string; name: string; forNewProjects?: boolean }[]>;
		setForNewProjects(id: string | null): Promise<void>;
	};
	documents: {
		listProjects(): Promise<{ id: string; title: string }[]>;
		readAllProjects(): Promise<ProjectDocument[]>;
	};
	recordingsDirs(): string[];
}

export interface ActionContext {
	host: ForkHost;
	services(): ForkServices | null;
	status(): RecorderStatus;
	dispatch(command: RecorderCommand): void;
	openSettings(): void;
}

export class ForkActions implements MenuBarActions {
	private pendingProject: string | null = null;

	constructor(private readonly context: ActionContext) {}

	/** The project the editor being opened should load, once. */
	takePendingProject(): string | null {
		const id = this.pendingProject;
		this.pendingProject = null;
		return id;
	}

	startRecording = (): void => {
		this.run(async () => {
			if (await this.ensureHud()) this.context.dispatch("start");
		});
	};

	recordScreen = (displayId: string | null): void => {
		this.run(async () => {
			const services = this.context.services();
			if (!services || !(await this.ensureHud())) return;
			if (services.systemPickerOwnsSources()) {
				setNextPickerModes(["display"]);
				this.context.dispatch("record-after-pick");
				return;
			}
			const id = displayId ?? String(screen.getPrimaryDisplay().id);
			const selected = await services.selectScreen(id).catch((error) => {
				console.warn("[menu-bar] could not select the screen:", error);
				return false;
			});
			this.context.dispatch(selected ? "start" : "record-after-pick");
		});
	};

	recordWindow = (): void => {
		this.run(async () => {
			if (!(await this.ensureHud())) return;
			// Only Apple's picker can be narrowed; the app's own selector has a Windows tab.
			if (this.context.services()?.systemPickerOwnsSources()) setNextPickerModes(["window"]);
			this.context.dispatch("record-after-pick");
		});
	};

	openSourceSelector = (): void => {
		this.run(async () => {
			if (await this.ensureHud()) this.context.dispatch("open-selector");
		});
	};

	stopRecording = (): void => {
		const status = this.context.status();
		if (!commandAllowed("stop", status)) return;
		if (recorderPhase(status) === "countdown") {
			this.context.dispatch("stop");
			return;
		}
		// Upstream's own tray stop, which the HUD has always listened for.
		this.context.host.getMainWindow()?.webContents.send("stop-recording-from-tray");
	};

	togglePause = (): void => {
		if (commandAllowed("toggle-pause", this.context.status())) {
			this.context.dispatch("toggle-pause");
		}
	};

	selectPreset = (id: string | null): void => {
		this.run(async () => {
			await this.context.services()?.presets.setForNewProjects(id);
		});
	};

	openMainWindow = (): void => {
		this.context.host.showMainWindow();
	};

	openSettings = (): void => {
		this.context.openSettings();
	};

	quit = (): void => {
		app.quit();
	};

	openProject = (id: string): void => {
		this.run(() => this.showProject(id));
	};

	openLatestRecording = (): void => {
		this.run(async () => {
			const services = this.context.services();
			if (!services) return;
			if (this.busy()) return this.message("dialogs.busy");
			const files: { dir: string; name: string }[] = [];
			for (const dir of new Set(services.recordingsDirs())) {
				const names = await readdir(dir).catch(() => [] as string[]);
				files.push(...names.map((name) => ({ dir, name })));
			}
			const latest = latestRecordingName(files.map((file) => file.name));
			const file = files.find((candidate) => candidate.name === latest);
			if (!file) return this.message("dialogs.noRecording");
			const filePath = path.join(file.dir, file.name);
			const [owner] = (await services.documents.readAllProjects())
				.filter((document) => document.assets.some((asset) => asset.originalPath === filePath))
				.sort((a, b) => b.project.updatedAt.localeCompare(a.project.updatedAt));
			if (owner) await this.showProject(owner.project.id);
			else shell.showItemInFolder(filePath);
		});
	};

	async menuData(displayLabel: (index: number) => string): Promise<MenuBarData> {
		const status = this.context.status();
		const services = this.context.services();
		const idle = recorderPhase(status) === "idle";
		const [presets, projects] =
			idle && services
				? await Promise.all([
						services.presets.list().catch(() => []),
						services.documents.listProjects().catch(() => []),
					])
				: [[], []];
		// Apple's picker chooses the display itself, so a list here would promise too much.
		const displays = services?.systemPickerOwnsSources() ? [] : screen.getAllDisplays();
		return {
			status,
			presets: presets.map((preset) => ({
				id: preset.id,
				name: preset.name,
				selected: preset.forNewProjects === true,
			})),
			projects: projects.slice(0, RECENT_PROJECT_LIMIT).map((project) => ({
				id: project.id,
				title: project.title || forkT("menu.untitled"),
			})),
			displays: displays.map((display, index) => ({
				id: String(display.id),
				name: display.label || displayLabel(index + 1),
			})),
			extraItems: idle ? this.context.host.trayItems() : [],
		};
	}

	private busy(): boolean {
		return recorderPhase(this.context.status()) !== "idle";
	}

	private editorWindow(): BrowserWindow | null {
		const win = this.context.host.getMainWindow();
		return win && !win.isDestroyed() && this.context.host.isEditorWindow(win) ? win : null;
	}

	/**
	 * Brings up the recording HUD for a new take. Leaving the editor is asked first, and
	 * refused with unsaved work. False when no take may start now.
	 */
	private async ensureHud(): Promise<boolean> {
		const { host } = this.context;
		if (this.busy()) {
			host.showMainWindow();
			return false;
		}
		if (!this.editorWindow()) {
			host.showMainWindow();
			return true;
		}
		host.showMainWindow();
		if (host.hasUnsavedChanges()) {
			await this.message("dialogs.unsaved");
			return false;
		}
		app.focus({ steal: true });
		const { response } = await host.showMessageBox({
			type: "question",
			title: host.productName,
			message: forkT("dialogs.closeEditor"),
			detail: forkT("dialogs.closeEditorDetail"),
			buttons: [forkT("dialogs.closeEditorConfirm"), forkT("dialogs.cancel")],
			defaultId: 0,
			cancelId: 1,
		});
		const services = this.context.services();
		// Asked again: the dialog can stay open for any length of time.
		if (response !== 0 || !services || this.busy() || host.hasUnsavedChanges()) return false;
		services.switchToHud();
		return true;
	}

	private async showProject(id: string): Promise<void> {
		const { host } = this.context;
		if (this.busy()) return this.message("dialogs.busy");
		const editor = this.editorWindow();
		if (!editor) {
			this.pendingProject = id;
			host.openEditor();
			return;
		}
		bringToFront(editor);
		if (host.hasUnsavedChanges()) return this.message("dialogs.unsaved");
		editor.webContents.send(FORK_CHANNELS.openProject, id);
	}

	private async message(key: string, detail?: string): Promise<void> {
		app.focus({ steal: true });
		await this.context.host.showMessageBox({
			type: "info",
			title: this.context.host.productName,
			message: forkT(key),
			detail,
		});
	}

	private run(task: () => Promise<void>): void {
		task().catch((error) => {
			console.error("[menu-bar] action failed:", error);
			this.message("dialogs.failed", error instanceof Error ? error.message : undefined).catch(
				() => undefined,
			);
		});
	}
}
