// The fork's own app preferences: appearance, macOS lifecycle and the global recording
// shortcuts. Pure (no electron, no DOM) so main, the renderer and the tests share it.

import type { ShortcutBinding } from "../shortcuts";

export const APPEARANCE_PREFERENCES = ["system", "light", "dark"] as const;
export type AppearancePreference = (typeof APPEARANCE_PREFERENCES)[number];

export interface LifecycleSettings {
	showMenuBarIcon: boolean;
	showDockIcon: boolean;
	autoHideDockIcon: boolean;
	keepRunningOnClose: boolean;
	launchAtLogin: boolean;
	launchHidden: boolean;
	openWindowOnDockClick: boolean;
}

export const DEFAULT_LIFECYCLE: LifecycleSettings = {
	showMenuBarIcon: true,
	showDockIcon: true,
	autoHideDockIcon: true,
	keepRunningOnClose: true,
	launchAtLogin: false,
	launchHidden: false,
	openWindowOnDockClick: true,
};

/** Showing the main window is not here: it is the existing `openApp` shortcut. */
export const GLOBAL_ACTIONS = [
	"startRecording",
	"stopRecording",
	"togglePause",
	"openSourceSelector",
] as const;
export type GlobalAction = (typeof GLOBAL_ACTIONS)[number];
export type GlobalShortcutSettings = Record<GlobalAction, ShortcutBinding | null>;

/** All unset: a global shortcut takes its keys from every other app, so the user opts in. */
export const DEFAULT_GLOBAL_SHORTCUTS: GlobalShortcutSettings = {
	startRecording: null,
	stopRecording: null,
	togglePause: null,
	openSourceSelector: null,
};

export interface ForkPreferences {
	/** `null` until chosen or migrated; it behaves as "system". */
	appearance: AppearancePreference | null;
	lifecycle: LifecycleSettings;
	globalShortcuts: GlobalShortcutSettings;
}

export function isAppearancePreference(value: unknown): value is AppearancePreference {
	return APPEARANCE_PREFERENCES.includes(value as AppearancePreference);
}

function record(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

export function parseBinding(value: unknown): ShortcutBinding | null {
	const candidate = record(value);
	if (typeof candidate.key !== "string" || candidate.key.length === 0) return null;
	return {
		key: candidate.key,
		...(candidate.ctrl === true ? { ctrl: true } : {}),
		...(candidate.shift === true ? { shift: true } : {}),
		...(candidate.alt === true ? { alt: true } : {}),
	};
}

/** Only known keys with boolean values: both a stored file and a renderer's patch pass here. */
export function parseLifecyclePatch(value: unknown): Partial<LifecycleSettings> {
	const raw = record(value);
	const patch: Partial<LifecycleSettings> = {};
	for (const key of Object.keys(DEFAULT_LIFECYCLE) as (keyof LifecycleSettings)[]) {
		const next = raw[key];
		if (typeof next === "boolean") patch[key] = next;
	}
	return patch;
}

export function parseForkPreferences(value: unknown): ForkPreferences {
	const raw = record(value);
	const shortcuts = record(raw.globalShortcuts);
	const globalShortcuts = { ...DEFAULT_GLOBAL_SHORTCUTS };
	for (const action of GLOBAL_ACTIONS) globalShortcuts[action] = parseBinding(shortcuts[action]);
	return {
		appearance: isAppearancePreference(raw.appearance) ? raw.appearance : null,
		lifecycle: { ...DEFAULT_LIFECYCLE, ...parseLifecyclePatch(raw.lifecycle) },
		globalShortcuts,
	};
}
