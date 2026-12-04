import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserWindow } from "electron";
import { bringToFront } from "../bringToFront";
import { ASSET_BASE_URL_ARG } from "../windows";
import { followWindowTheme, windowBackground } from "./appearance";

// The main process is bundled into dist-electron, where preload.mjs sits beside it.
const __dirname = path.dirname(fileURLToPath(import.meta.url));

let settingsWindow: BrowserWindow | null = null;

export function getSettingsWindow(): BrowserWindow | null {
	return settingsWindow && !settingsWindow.isDestroyed() ? settingsWindow : null;
}

/** The Settings window: ordinary and opaque, reachable with no other window open. */
export function openSettingsWindow(title: string): BrowserWindow {
	const existing = getSettingsWindow();
	if (existing) {
		bringToFront(existing);
		return existing;
	}
	const win = new BrowserWindow({
		width: 780,
		height: 600,
		minWidth: 640,
		minHeight: 460,
		title,
		fullscreenable: false,
		backgroundColor: windowBackground(),
		show: false,
		webPreferences: {
			preload: path.join(__dirname, "preload.mjs"),
			additionalArguments: [ASSET_BASE_URL_ARG],
			nodeIntegration: false,
			contextIsolation: true,
		},
	});
	settingsWindow = win;
	win.once("closed", () => {
		if (settingsWindow === win) settingsWindow = null;
	});
	followWindowTheme(win);
	if (process.platform !== "darwin") win.setAutoHideMenuBar(true);
	win.once("ready-to-show", () => win.show());
	const devServer = process.env["VITE_DEV_SERVER_URL"];
	if (devServer) {
		win.loadURL(`${devServer}?windowType=settings`);
	} else {
		win.loadFile(path.join(__dirname, "..", "dist", "index.html"), {
			query: { windowType: "settings" },
		});
	}
	return win;
}
