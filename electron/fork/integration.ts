// The fork's one hook into the main process: appearance, the macOS lifecycle settings,
// the menu bar icon, the global recording shortcuts and the Settings window. main.ts
// creates it and calls in at the few places named below.

import { readFile } from "node:fs/promises";
import os from "node:os";
import { app, BrowserWindow, globalShortcut, ipcMain, shell, type WebContents } from "electron";
import {
	FORK_CHANNELS,
	type ForkAboutInfo,
	type ForkState,
	type SetShortcutResult,
} from "../../src/lib/fork/bridge";
import { checkGlobalShortcut } from "../../src/lib/fork/globalShortcutRules";
import {
	dockIconVisible,
	opensWindowOnDockClick,
	startsHidden,
	staysOpenWithoutWindows,
} from "../../src/lib/fork/lifecycle";
import {
	GLOBAL_ACTIONS,
	type GlobalAction,
	isAppearancePreference,
	type LifecycleSettings,
	parseBinding,
	parseLifecyclePatch,
} from "../../src/lib/fork/preferences";
import {
	parseRecorderStatus,
	type RecorderStatus,
	recorderPhase,
} from "../../src/lib/fork/recorder";
import {
	bindingsEqual,
	DEFAULT_SHORTCUTS,
	mergeWithDefaults,
	type ShortcutBinding,
	type ShortcutsConfig,
} from "../../src/lib/shortcuts";
import { bindingToAccelerator, isGlobalShortcutAvailable } from "../globalShortcut";
import { SHORTCUTS_FILE } from "../ipc/handlers";
import { applyAppearance } from "./appearance";
import { DockController } from "./dockController";
import { GlobalShortcutManager } from "./globalShortcutManager";
import { forkT } from "./i18n";
import { MenuBarIcon } from "./menuBar";
import { ForkActions, type ForkHost, type ForkServices } from "./menuBarActions";
import { buildMenuBarTemplate } from "./menuBarModel";
import { ForkPreferencesStore } from "./preferencesStore";
import { effectiveStatus, RecorderLink } from "./recorderLink";
import { getSettingsWindow, openSettingsWindow } from "./settingsWindow";

export type { ForkHost, ForkServices };

/** macOS sends `activate` while a launch settles; a silent launch must stay silent. */
const HIDDEN_LAUNCH_ACTIVATE_GRACE_MS = 1500;

/** Windows that are not "an open window of the app" as far as the Dock is concerned. */
function isAppWindowUrl(url: string): boolean {
	return (
		url !== "" &&
		!url.includes("windowType=countdown-overlay") &&
		!url.includes("windowType=camera-preview")
	);
}

export class ForkIntegration {
	private storeInstance: ForkPreferencesStore | null = null;
	private services: ForkServices | null = null;
	private shortcuts: GlobalShortcutManager | null = null;
	private dock: DockController | null = null;
	private quitRequested = false;
	private onlySettingsOpen = false;
	private hiddenLaunchAt = Number.NEGATIVE_INFINITY;
	private readonly watchedHuds = new Set<number>();
	private readonly link = new RecorderLink();
	private readonly isMac = process.platform === "darwin";
	private readonly isBench = process.argv.some((arg) => arg.startsWith("--bench="));
	private readonly actions: ForkActions;
	private readonly menuBar: MenuBarIcon;

	constructor(private readonly host: ForkHost) {
		this.actions = new ForkActions({
			host,
			services: () => this.services,
			status: () => this.status(),
			dispatch: (command) => this.link.dispatch(command, this.hudContents()?.id ?? null),
			openSettings: () => this.openSettings(),
		});
		this.menuBar = new MenuBarIcon({
			assetDir: host.assetDir,
			productName: host.productName,
			buildTemplate: async () =>
				buildMenuBarTemplate(
					await this.actions.menuData((number) =>
						forkT("menu.display", { number: String(number) }),
					),
					this.actions,
					forkT,
				),
		});
	}

	/** Before the first window, so nothing paints in the wrong theme. */
	initAppearance(): void {
		applyAppearance(this.store().get().appearance);
	}

	/** At ready: IPC and the window bookkeeping. */
	start(): void {
		const dock = this.isMac ? app.dock : undefined;
		if (dock) this.dock = new DockController(dock);
		this.registerIpc();
		app.on("browser-window-created", (_event, win) => {
			this.onlySettingsOpen = false;
			const reconcile = () => this.reconcileDock();
			win.webContents.on("did-finish-load", reconcile);
			win.once("closed", () => setImmediate(reconcile));
		});
		app.on("before-quit", () => {
			this.quitRequested = true;
		});
	}

	/** After registerIpcHandlers, which owns what the menu bar and shortcuts act on. */
	attach(services: ForkServices): void {
		this.services = services;
		this.shortcuts = new GlobalShortcutManager(globalShortcut, bindingToAccelerator, (action) =>
			this.runGlobalAction(action),
		);
		this.shortcuts.apply(this.store().get().globalShortcuts);
		this.syncMenuBar();
	}

	/** A take is counting down, running or being saved. */
	isBusy(): boolean {
		return recorderPhase(this.status()) !== "idle";
	}

	/** Whether this launch goes straight to the menu bar, with no window. */
	startsHidden(): boolean {
		const hidden = this.isMac && !this.isBench && startsHidden(this.store().get().lifecycle);
		if (hidden) {
			this.hiddenLaunchAt = Date.now();
			this.reconcileDock();
		}
		return hidden;
	}

	/** Whether a Dock click (or `activate`) may open the main window. */
	opensWindowOnActivate(): boolean {
		if (!this.isMac) return true;
		if (Date.now() - this.hiddenLaunchAt < HIDDEN_LAUNCH_ACTIVATE_GRACE_MS) return false;
		return opensWindowOnDockClick(this.store().get().lifecycle);
	}

	/** Asked from `window-all-closed`. */
	staysOpenWithoutWindows(): boolean {
		return (
			!this.isBench &&
			staysOpenWithoutWindows({
				platform: process.platform,
				settings: this.store().get().lifecycle,
				quitRequested: this.quitRequested,
				onlyClosedSettings: this.onlySettingsOpen,
			})
		);
	}

	/** A quit the user backed out of at the unsaved-changes prompt. */
	quitCancelled(): void {
		this.quitRequested = false;
	}

	/**
	 * The HUD's close button. True when handled here (macOS, keep running): the window
	 * closes to the menu bar, or only hides while it still holds a take.
	 */
	closeHudInsteadOfQuitting(): boolean {
		if (!this.isMac || !this.store().get().lifecycle.keepRunningOnClose) return false;
		const hud = this.host.getMainWindow();
		if (!hud || hud.isDestroyed()) return true;
		if (recorderPhase(this.status()) === "idle") hud.close();
		else hud.hide();
		return true;
	}

	/** Creates, updates or removes the menu bar icon. macOS only. */
	syncMenuBar(): void {
		if (!this.isMac || !app.isReady()) return;
		this.menuBar.sync(
			this.store().get().lifecycle.showMenuBarIcon,
			this.status(),
			this.host.recordingState().sourceName,
		);
	}

	openSettings(): void {
		const hadAppWindow = BrowserWindow.getAllWindows().some((win) =>
			isAppWindowUrl(win.webContents.getURL()),
		);
		const alreadyOpen = getSettingsWindow() !== null;
		// Regular app first: a window of an accessory app can open behind everything.
		void this.dock?.apply(true);
		openSettingsWindow(forkT("settings.title"));
		if (!alreadyOpen && !hadAppWindow) this.onlySettingsOpen = true;
		app.focus({ steal: true });
	}

	/** Whether a recording shortcut already holds these keys. */
	usesBinding(binding: ShortcutBinding): boolean {
		const globals = this.store().get().globalShortcuts;
		return GLOBAL_ACTIONS.some((action) => {
			const other = globals[action];
			return other !== null && bindingsEqual(other, binding);
		});
	}

	private store(): ForkPreferencesStore {
		this.storeInstance ??= new ForkPreferencesStore(app.getPath("userData"));
		return this.storeInstance;
	}

	private status(): RecorderStatus {
		return effectiveStatus(this.link.getStatus(), this.host.recordingState());
	}

	private hudContents(): WebContents | null {
		const win = this.host.getMainWindow();
		if (!win || win.isDestroyed()) return null;
		return win.webContents.getURL().includes("windowType=hud-overlay") ? win.webContents : null;
	}

	private runGlobalAction(action: GlobalAction): void {
		switch (action) {
			case "startRecording":
				this.actions.startRecording();
				break;
			case "stopRecording":
				this.actions.stopRecording();
				break;
			case "togglePause":
				this.actions.togglePause();
				break;
			case "openSourceSelector":
				this.actions.openSourceSelector();
				break;
		}
	}

	private reconcileDock(): void {
		if (!this.dock) return;
		const urls = BrowserWindow.getAllWindows()
			.filter((win) => !win.isDestroyed())
			.map((win) => win.webContents.getURL());
		const hasAppWindow = urls.some(isAppWindowUrl);
		// A window still without a URL may be about to be one: decide when it has loaded.
		if (!hasAppWindow && urls.includes("")) return;
		this.dock
			.apply(dockIconVisible(this.store().get().lifecycle, hasAppWindow))
			.catch((error) => console.warn("[dock] could not update the Dock icon:", error));
	}

	private loginItemSupported(): boolean {
		return app.isPackaged && (this.isMac || process.platform === "win32");
	}

	private state(): ForkState {
		const preferences = this.store().get();
		const supported = this.loginItemSupported();
		return {
			platform: process.platform,
			appearance: preferences.appearance ?? "system",
			lifecycle: preferences.lifecycle,
			globalShortcuts: preferences.globalShortcuts,
			registrations:
				this.shortcuts?.getStatuses() ??
				(Object.fromEntries(GLOBAL_ACTIONS.map((action) => [action, "unset"])) as Record<
					GlobalAction,
					"unset"
				>),
			globalShortcutsAvailable: isGlobalShortcutAvailable(),
			loginItemSupported: supported,
			loginItemPending:
				supported && preferences.lifecycle.launchAtLogin && !app.getLoginItemSettings().openAtLogin,
		};
	}

	private broadcast(): ForkState {
		const state = this.state();
		for (const win of BrowserWindow.getAllWindows()) {
			if (!win.isDestroyed()) win.webContents.send(FORK_CHANNELS.stateChanged, state);
		}
		return state;
	}

	private setLifecycle(value: unknown): ForkState {
		const patch = parseLifecyclePatch(value);
		if (!this.loginItemSupported()) delete patch.launchAtLogin;
		const lifecycle: LifecycleSettings = { ...this.store().get().lifecycle, ...patch };
		this.store().update({ lifecycle });
		// Only on an explicit change of this switch: never re-registered behind the user's back.
		if (patch.launchAtLogin !== undefined) {
			app.setLoginItemSettings({ openAtLogin: patch.launchAtLogin });
		}
		// The Dock first, so there is no moment with neither icon.
		this.reconcileDock();
		this.syncMenuBar();
		return this.broadcast();
	}

	private async appShortcuts(): Promise<ShortcutsConfig> {
		try {
			return mergeWithDefaults(JSON.parse(await readFile(SHORTCUTS_FILE, "utf-8")));
		} catch {
			return DEFAULT_SHORTCUTS;
		}
	}

	private async setGlobalShortcut(target: unknown, value: unknown): Promise<SetShortcutResult> {
		const action = GLOBAL_ACTIONS.find((candidate) => candidate === target);
		if (!action || !this.shortcuts) throw new Error("Unknown global shortcut");
		const binding = value === null ? null : parseBinding(value);
		if (value !== null && !binding) throw new Error("Not a shortcut");
		const appShortcuts = await this.appShortcuts();
		const previous = this.store().get().globalShortcuts;
		if (binding) {
			const rejection = checkGlobalShortcut(binding, action, {
				globals: previous,
				appShortcuts,
				isMac: this.isMac,
			});
			if (rejection) return { ok: false, error: rejection };
		}
		const next = { ...previous, [action]: binding };
		this.shortcuts.setSuspended(false);
		if (this.shortcuts.apply(next)[action] === "failed") {
			this.shortcuts.apply(previous);
			this.broadcast();
			return { ok: false, error: { reason: "registration-failed" } };
		}
		this.store().update({ globalShortcuts: next });
		this.broadcast();
		return { ok: true };
	}

	private about(): ForkAboutInfo {
		return {
			version: app.getVersion(),
			packaged: app.isPackaged,
			platform: process.platform,
			arch: process.arch,
			osVersion: process.getSystemVersion?.() ?? os.release(),
			electron: process.versions.electron,
			chrome: process.versions.chrome,
			node: process.versions.node,
		};
	}

	private registerIpc(): void {
		ipcMain.handle(FORK_CHANNELS.getState, () => this.state());
		ipcMain.handle(FORK_CHANNELS.setAppearance, (_event, value: unknown) => {
			if (!isAppearancePreference(value)) throw new Error("Unknown appearance");
			this.store().update({ appearance: value });
			applyAppearance(value);
			return this.broadcast();
		});
		ipcMain.handle(FORK_CHANNELS.migrateAppearance, (_event, value: unknown) => {
			if (!isAppearancePreference(value) || this.store().get().appearance !== null) {
				return this.state();
			}
			this.store().update({ appearance: value });
			applyAppearance(value);
			return this.broadcast();
		});
		ipcMain.handle(FORK_CHANNELS.setLifecycle, (_event, patch: unknown) =>
			this.setLifecycle(patch),
		);
		ipcMain.handle(FORK_CHANNELS.setGlobalShortcut, (_event, target: unknown, value: unknown) =>
			this.setGlobalShortcut(target, value),
		);
		ipcMain.handle(FORK_CHANNELS.suspendShortcuts, (event, suspended: unknown) => {
			this.shortcuts?.setSuspended(suspended === true);
			// A window closed mid-capture must not leave the shortcuts off.
			if (suspended === true) {
				event.sender.once("destroyed", () => this.shortcuts?.setSuspended(false));
			}
		});
		ipcMain.handle(FORK_CHANNELS.openSettings, () => this.openSettings());
		ipcMain.handle(FORK_CHANNELS.about, () => this.about());
		ipcMain.handle(FORK_CHANNELS.showPermissions, () => this.host.showPermissions());
		ipcMain.handle(FORK_CHANNELS.openRecordingsFolder, async () => {
			const [dir] = this.services?.recordingsDirs() ?? [];
			if (dir) await shell.openPath(dir);
		});
		ipcMain.handle(FORK_CHANNELS.takePendingProject, (event) =>
			event.sender === this.host.getMainWindow()?.webContents
				? this.actions.takePendingProject()
				: null,
		);
		ipcMain.on(FORK_CHANNELS.recorderReady, (event) => {
			const sender = event.sender;
			if (sender !== this.hudContents()) return;
			const id = sender.id;
			if (!this.watchedHuds.has(id)) {
				this.watchedHuds.add(id);
				sender.once("destroyed", () => {
					this.watchedHuds.delete(id);
					if (this.link.gone(id)) this.syncMenuBar();
				});
			}
			this.link.ready({
				id,
				send: (command) => {
					if (!sender.isDestroyed()) sender.send(FORK_CHANNELS.recorderCommand, command);
				},
			});
		});
		ipcMain.on(FORK_CHANNELS.recorderStatus, (event, status: unknown) => {
			if (event.sender !== this.hudContents()) return;
			this.link.report(event.sender.id, parseRecorderStatus(status));
			this.syncMenuBar();
		});
	}
}
