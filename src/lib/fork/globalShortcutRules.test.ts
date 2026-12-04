import { describe, expect, it } from "vitest";
import { DEFAULT_SHORTCUTS } from "../shortcuts";
import { bindingFromKeyEvent, checkGlobalShortcut } from "./globalShortcutRules";
import { DEFAULT_GLOBAL_SHORTCUTS } from "./preferences";

const context = { globals: DEFAULT_GLOBAL_SHORTCUTS, appShortcuts: DEFAULT_SHORTCUTS, isMac: true };
const check = (binding: Parameters<typeof checkGlobalShortcut>[0], overrides = {}) =>
	checkGlobalShortcut(binding, "startRecording", { ...context, ...overrides });

describe("checkGlobalShortcut", () => {
	it("accepts a free combination and a bare function key", () => {
		expect(check({ key: "9", ctrl: true, alt: true })).toBeNull();
		expect(check({ key: "f13" })).toBeNull();
	});

	it("needs more than Shift", () => {
		expect(check({ key: "r" })).toEqual({ reason: "needs-modifier" });
		expect(check({ key: "r", shift: true })).toEqual({ reason: "needs-modifier" });
	});

	it.each([
		{ key: "q", ctrl: true },
		{ key: " ", ctrl: true },
		{ key: "tab", ctrl: true },
		{ key: "4", ctrl: true, shift: true },
		{ key: "5", ctrl: true, shift: true },
	])("refuses the macOS shortcut %o", (binding) => {
		expect(check(binding)).toEqual({ reason: "reserved-system" });
	});

	it("applies the macOS list on macOS only", () => {
		expect(check({ key: "4", ctrl: true, shift: true }, { isMac: false })).toBeNull();
	});

	it("refuses the app's menu accelerators", () => {
		expect(check({ key: "s", ctrl: true })).toEqual({ reason: "reserved-app" });
	});

	it("reports conflicts with other global and in-app shortcuts", () => {
		const taken = { key: "9", ctrl: true, alt: true };
		expect(
			check(taken, { globals: { ...DEFAULT_GLOBAL_SHORTCUTS, stopRecording: taken } }),
		).toEqual({ reason: "conflict-global", action: "stopRecording" });
		expect(check(DEFAULT_SHORTCUTS.openApp)).toEqual({
			reason: "conflict-global",
			action: "showMainWindow",
		});
		const appShortcuts = { ...DEFAULT_SHORTCUTS, addZoom: taken };
		expect(check(taken, { appShortcuts })).toEqual({
			reason: "conflict-in-app",
			action: "addZoom",
		});
	});

	it("lets a shortcut be saved again over itself", () => {
		const own = { key: "9", ctrl: true, alt: true };
		expect(
			check(own, { globals: { ...DEFAULT_GLOBAL_SHORTCUTS, startRecording: own } }),
		).toBeNull();
		expect(checkGlobalShortcut(DEFAULT_SHORTCUTS.openApp, "showMainWindow", context)).toBeNull();
	});
});

describe("bindingFromKeyEvent", () => {
	const event = {
		key: "®",
		code: "KeyR",
		ctrlKey: false,
		metaKey: true,
		shiftKey: false,
		altKey: true,
	};

	it("reads letters from the physical key, as Option changes the character", () => {
		expect(bindingFromKeyEvent(event)).toEqual({ key: "r", ctrl: true, alt: true });
	});

	it("waits while only modifiers are down", () => {
		expect(bindingFromKeyEvent({ ...event, key: "Meta", code: "MetaLeft" })).toBeNull();
	});
});
