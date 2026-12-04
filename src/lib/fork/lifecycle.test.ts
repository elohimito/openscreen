import { describe, expect, it } from "vitest";
import {
	dockIconVisible,
	opensWindowOnDockClick,
	startsHidden,
	staysOpenWithoutWindows,
} from "./lifecycle";
import { DEFAULT_LIFECYCLE, type LifecycleSettings } from "./preferences";

const keys = Object.keys(DEFAULT_LIFECYCLE) as (keyof LifecycleSettings)[];
/** Every combination of the switches. */
const combinations: LifecycleSettings[] = Array.from({ length: 2 ** keys.length }, (_, bits) =>
	Object.fromEntries(keys.map((key, index) => [key, Boolean(bits & (1 << index))])),
) as unknown as LifecycleSettings[];

describe("macOS lifecycle", () => {
	it("never leaves the app without a menu bar icon and without a Dock icon", () => {
		for (const settings of combinations) {
			for (const hasWindow of [true, false]) {
				expect(settings.showMenuBarIcon || dockIconVisible(settings, hasWindow)).toBe(true);
			}
			if (!settings.showMenuBarIcon) {
				expect(startsHidden(settings)).toBe(false);
				expect(opensWindowOnDockClick(settings)).toBe(true);
			}
		}
	});

	it("always shows the Dock icon while a window is open", () => {
		for (const settings of combinations) expect(dockIconVisible(settings, true)).toBe(true);
	});

	it("hides the Dock icon with no window by default, and keeps it when asked", () => {
		expect(dockIconVisible(DEFAULT_LIFECYCLE, false)).toBe(false);
		expect(dockIconVisible({ ...DEFAULT_LIFECYCLE, autoHideDockIcon: false }, false)).toBe(true);
		expect(
			dockIconVisible(
				{ ...DEFAULT_LIFECYCLE, autoHideDockIcon: false, showDockIcon: false },
				false,
			),
		).toBe(false);
	});

	it("keeps running without windows on macOS only, and never against a quit", () => {
		const base = {
			platform: "darwin",
			settings: DEFAULT_LIFECYCLE,
			quitRequested: false,
			onlyClosedSettings: false,
		};
		expect(staysOpenWithoutWindows(base)).toBe(true);
		expect(staysOpenWithoutWindows({ ...base, quitRequested: true })).toBe(false);
		expect(staysOpenWithoutWindows({ ...base, platform: "linux" })).toBe(false);
		const quitOnClose = { ...DEFAULT_LIFECYCLE, keepRunningOnClose: false };
		expect(staysOpenWithoutWindows({ ...base, settings: quitOnClose })).toBe(false);
		expect(
			staysOpenWithoutWindows({ ...base, settings: quitOnClose, onlyClosedSettings: true }),
		).toBe(true);
	});
});
