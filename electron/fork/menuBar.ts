// The macOS menu bar icon: the one tray the app has there. Upstream's createTray and
// updateTrayMenu hand over to this on darwin, so there is never a second icon.

import path from "node:path";
import {
	Menu,
	type MenuItemConstructorOptions,
	nativeImage,
	systemPreferences,
	Tray,
} from "electron";
import { type RecorderStatus, recorderPhase } from "../../src/lib/fork/recorder";
import { forkT } from "./i18n";
import { menuBarStatusLabel, menuBarTitle } from "./menuBarModel";
import { seedMenuBarPosition } from "./menuBarPosition";

export interface MenuBarDeps {
	/** The folder of the public assets. */
	assetDir: () => string;
	productName: string;
	buildTemplate: () => Promise<MenuItemConstructorOptions[]>;
}

export class MenuBarIcon {
	private tray: Tray | null = null;
	private showingRecording: boolean | null = null;
	private opening = false;

	constructor(private readonly deps: MenuBarDeps) {}

	sync(visible: boolean, status: RecorderStatus, sourceName: string): void {
		if (!visible) {
			this.destroy();
			return;
		}
		const tray = this.tray ?? this.create();
		const phase = recorderPhase(status);
		const recording = phase === "recording" || phase === "paused";
		if (recording !== this.showingRecording) {
			this.showingRecording = recording;
			tray.setImage(this.image(recording));
		}
		tray.setTitle(menuBarTitle(status, forkT), { fontType: "monospacedDigit" });
		const label = menuBarStatusLabel(status, forkT);
		tray.setToolTip(
			recording && sourceName
				? `${this.deps.productName}: ${label} (${sourceName})`
				: `${this.deps.productName}: ${label}`,
		);
	}

	destroy(): void {
		this.tray?.destroy();
		this.tray = null;
		this.showingRecording = null;
	}

	private create(): Tray {
		seedMenuBarPosition(systemPreferences);
		const tray = new Tray(this.image(false));
		// No setContextMenu: a menu built at click time has current presets, projects and
		// clock, and does not need rebuilding every second of a take.
		const open = () => {
			void this.open();
		};
		tray.on("click", open);
		tray.on("right-click", open);
		this.tray = tray;
		return tray;
	}

	private async open(): Promise<void> {
		if (this.opening) return;
		this.opening = true;
		try {
			const template = await this.deps.buildTemplate();
			this.tray?.popUpContextMenu(Menu.buildFromTemplate(template));
		} catch (error) {
			console.error("[menu-bar] could not open the menu:", error);
		} finally {
			this.opening = false;
		}
	}

	private image(recording: boolean) {
		const dir = this.deps.assetDir();
		if (recording) {
			// Coloured on purpose, so it stands out among the monochrome icons.
			return nativeImage
				.createFromPath(path.join(dir, "rec-button.png"))
				.resize({ width: 16, height: 16, quality: "best" });
		}
		// Unresized: createFromPath picks up the @2x file beside it.
		const image = nativeImage.createFromPath(path.join(dir, "trayTemplate.png"));
		image.setTemplateImage(true);
		return image;
	}
}
