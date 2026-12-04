import { describe, expect, it } from "vitest";
import {
	DEFAULT_GLOBAL_SHORTCUTS,
	DEFAULT_LIFECYCLE,
	parseForkPreferences,
	parseLifecyclePatch,
} from "./preferences";

describe("fork preferences", () => {
	it("defaults to System, nothing at login and no global shortcut", () => {
		const preferences = parseForkPreferences(null);
		expect(preferences.appearance).toBeNull();
		expect(preferences.lifecycle).toEqual({
			showMenuBarIcon: true,
			showDockIcon: true,
			autoHideDockIcon: true,
			keepRunningOnClose: true,
			launchAtLogin: false,
			launchHidden: false,
			openWindowOnDockClick: true,
		});
		expect(preferences.globalShortcuts).toEqual(DEFAULT_GLOBAL_SHORTCUTS);
		expect(Object.values(preferences.globalShortcuts).every((value) => value === null)).toBe(true);
	});

	it("keeps what is valid in a damaged file", () => {
		const preferences = parseForkPreferences({
			appearance: "purple",
			lifecycle: { showMenuBarIcon: false, keepRunningOnClose: "yes" },
			globalShortcuts: {
				startRecording: { key: "r", ctrl: true, alt: 1 },
				stopRecording: { ctrl: true },
				madeUp: { key: "x" },
			},
		});
		expect(preferences.appearance).toBeNull();
		expect(preferences.lifecycle).toEqual({ ...DEFAULT_LIFECYCLE, showMenuBarIcon: false });
		expect(preferences.globalShortcuts.startRecording).toEqual({ key: "r", ctrl: true });
		expect(preferences.globalShortcuts.stopRecording).toBeNull();
		expect(preferences.globalShortcuts).not.toHaveProperty("madeUp");
	});

	it("passes only known boolean switches from a patch", () => {
		expect(parseLifecyclePatch({ launchHidden: true, other: true, showDockIcon: 0 })).toEqual({
			launchHidden: true,
		});
	});
});
