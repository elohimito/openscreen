// Native side of the appearance setting. `nativeTheme.themeSource` is the single switch:
// it drives `prefers-color-scheme` in every renderer, native menus, dialogs and window
// chrome, and keeps following macOS while set to "system".

import { type BrowserWindow, nativeTheme } from "electron";
import type { AppearancePreference } from "../../src/lib/fork/preferences";

function isDark(): boolean {
	try {
		return nativeTheme.shouldUseDarkColors;
	} catch {
		// Unit tests mock "electron" without nativeTheme.
		return true;
	}
}

/**
 * What native code paints before the page does: `--bg` of design-tokens.css in light,
 * and in dark whatever that window has always used.
 */
export function windowBackground(dark = "#09090b", light = "#eaeef3"): string {
	return isDark() ? dark : light;
}

/** Keeps an opaque window's native backing in step with the theme. */
export function followWindowTheme(win: BrowserWindow, dark?: string, light?: string): void {
	try {
		const repaint = () => {
			if (!win.isDestroyed()) win.setBackgroundColor(windowBackground(dark, light));
		};
		nativeTheme.on("updated", repaint);
		win.once("closed", () => nativeTheme.removeListener("updated", repaint));
	} catch {
		// As above.
	}
}

export function applyAppearance(preference: AppearancePreference | null): void {
	nativeTheme.themeSource = preference ?? "system";
}
