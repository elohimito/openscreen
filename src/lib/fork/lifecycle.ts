// What the macOS lifecycle settings mean. The one invariant: the app is never left with
// neither a menu bar icon nor a Dock icon.

import type { LifecycleSettings } from "./preferences";

export function dockIconVisible(settings: LifecycleSettings, hasAppWindow: boolean): boolean {
	// Without the menu bar icon the Dock is the only way back in.
	if (!settings.showMenuBarIcon) return true;
	if (hasAppWindow) return true;
	return settings.showDockIcon && !settings.autoHideDockIcon;
}

export function startsHidden(settings: LifecycleSettings): boolean {
	return settings.launchHidden && settings.showMenuBarIcon;
}

export function opensWindowOnDockClick(settings: LifecycleSettings): boolean {
	return settings.openWindowOnDockClick || !settings.showMenuBarIcon;
}

/**
 * Whether closing the last window leaves the app running. A quit already asked for
 * (Cmd+Q interrupted by the unsaved-changes prompt) always goes through.
 */
export function staysOpenWithoutWindows(input: {
	platform: string;
	settings: LifecycleSettings;
	quitRequested: boolean;
	/** The last window to close was Settings, opened with no main window. */
	onlyClosedSettings: boolean;
}): boolean {
	if (input.platform !== "darwin" || input.quitRequested) return false;
	return input.settings.keepRunningOnClose || input.onlyClosedSettings;
}
