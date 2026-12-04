// Which key combinations may become a global shortcut.

import {
	bindingsEqual,
	FIXED_SHORTCUTS,
	SHORTCUT_ACTIONS,
	type ShortcutAction,
	type ShortcutBinding,
	type ShortcutsConfig,
} from "../shortcuts";
import { GLOBAL_ACTIONS, type GlobalAction, type GlobalShortcutSettings } from "./preferences";

export type GlobalTarget = GlobalAction | "showMainWindow";

export type ShortcutRejection =
	| { reason: "needs-modifier" }
	| { reason: "reserved-system" }
	| { reason: "reserved-app" }
	| { reason: "conflict-global"; action: GlobalTarget }
	| { reason: "conflict-in-app"; action: ShortcutAction };

/** `ctrl` is Command on macOS, as everywhere in ShortcutBinding. */
const cmd = (key: string, extra: { shift?: boolean; alt?: boolean } = {}): ShortcutBinding => ({
	key,
	ctrl: true,
	...extra,
});

/** Combinations macOS itself owns by default. */
export const MAC_SYSTEM_SHORTCUTS: readonly ShortcutBinding[] = [
	cmd("q"),
	cmd("q", { shift: true }),
	cmd("q", { alt: true, shift: true }),
	cmd("w"),
	cmd("w", { alt: true }),
	cmd("h"),
	cmd("h", { alt: true }),
	cmd("m"),
	cmd("m", { alt: true }),
	cmd("tab"),
	cmd("tab", { shift: true }),
	cmd("`"),
	cmd(" "),
	cmd(" ", { alt: true }),
	cmd("escape", { alt: true }),
	cmd("d", { alt: true }),
	cmd("3", { shift: true }),
	cmd("4", { shift: true }),
	cmd("5", { shift: true }),
	cmd("6", { shift: true }),
	cmd("/", { shift: true }),
	cmd(","),
];

/** The app's own menu accelerators, which a global shortcut would swallow. */
export const APP_MENU_SHORTCUTS: readonly ShortcutBinding[] = [
	cmd("n"),
	cmd("o"),
	cmd("s"),
	cmd("s", { shift: true }),
	cmd("a"),
	cmd("c"),
	cmd("v"),
	cmd("x"),
	cmd("z"),
	cmd("z", { shift: true }),
	cmd("r"),
	cmd("r", { shift: true }),
	cmd("0"),
	cmd("="),
	cmd("-"),
];

const FUNCTION_KEY = /^f([1-9]|1[0-9]|2[0-4])$/;

export function checkGlobalShortcut(
	binding: ShortcutBinding,
	target: GlobalTarget,
	context: {
		globals: GlobalShortcutSettings;
		appShortcuts: ShortcutsConfig;
		isMac: boolean;
	},
): ShortcutRejection | null {
	// Shift alone would take a typed capital away from every app.
	if (!binding.ctrl && !binding.alt && !FUNCTION_KEY.test(binding.key.toLowerCase())) {
		return { reason: "needs-modifier" };
	}
	if (context.isMac && MAC_SYSTEM_SHORTCUTS.some((other) => bindingsEqual(other, binding))) {
		return { reason: "reserved-system" };
	}
	const reservedByApp =
		APP_MENU_SHORTCUTS.some((other) => bindingsEqual(other, binding)) ||
		FIXED_SHORTCUTS.some((fixed) => fixed.bindings.some((b) => bindingsEqual(b, binding)));
	if (reservedByApp) return { reason: "reserved-app" };
	for (const action of GLOBAL_ACTIONS) {
		const other = context.globals[action];
		if (action !== target && other && bindingsEqual(other, binding)) {
			return { reason: "conflict-global", action };
		}
	}
	if (target !== "showMainWindow" && bindingsEqual(context.appShortcuts.openApp, binding)) {
		return { reason: "conflict-global", action: "showMainWindow" };
	}
	for (const action of SHORTCUT_ACTIONS) {
		if (action !== "openApp" && bindingsEqual(context.appShortcuts[action], binding)) {
			return { reason: "conflict-in-app", action };
		}
	}
	return null;
}

const MODIFIER_KEYS = new Set(["Control", "Shift", "Alt", "Meta"]);

/**
 * The binding a keypress stands for, or null while only modifiers are down. Letters and
 * digits are read from the physical key: with Option held, macOS reports `®` for R.
 */
export function bindingFromKeyEvent(event: {
	key: string;
	code: string;
	ctrlKey: boolean;
	metaKey: boolean;
	shiftKey: boolean;
	altKey: boolean;
}): ShortcutBinding | null {
	if (MODIFIER_KEYS.has(event.key)) return null;
	const physical = /^(?:Key([A-Z])|Digit([0-9]))$/.exec(event.code);
	const key = (physical?.[1] ?? physical?.[2] ?? event.key).toLowerCase();
	return {
		key,
		...(event.ctrlKey || event.metaKey ? { ctrl: true } : {}),
		...(event.shiftKey ? { shift: true } : {}),
		...(event.altKey ? { alt: true } : {}),
	};
}
