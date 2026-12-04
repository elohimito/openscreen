// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	getTheme,
	LEGACY_THEME_KEY,
	MIGRATED_KEY,
	resetAppearanceForTests,
	resolveTheme,
	setAppearance,
	startAppearance,
} from "./appearance";

let systemDark = false;
let mediaListener: (() => void) | null = null;

beforeEach(() => {
	systemDark = false;
	mediaListener = null;
	localStorage.clear();
	document.documentElement.removeAttribute("data-theme");
	document.documentElement.className = "";
	window.matchMedia = (() => ({
		get matches() {
			return systemDark;
		},
		addEventListener: (_type: string, listener: () => void) => {
			mediaListener = listener;
		},
	})) as unknown as typeof window.matchMedia;
	resetAppearanceForTests();
});

afterEach(() => {
	delete (window as unknown as { openscreenFork?: unknown }).openscreenFork;
});

const isDark = () => document.documentElement.getAttribute("data-theme") === "dark";

describe("appearance", () => {
	it("resolves the preference", () => {
		expect(resolveTheme("system", true)).toBe("dark");
		expect(resolveTheme("light", true)).toBe("light");
	});

	it("follows the system live by default", () => {
		startAppearance();
		expect(isDark()).toBe(false);
		systemDark = true;
		mediaListener?.();
		expect(isDark()).toBe(true);
		expect(document.documentElement.classList.contains("dark")).toBe(true);
	});

	it("keeps an explicit choice over the system, without a main process", async () => {
		systemDark = true;
		startAppearance();
		await setAppearance("light");
		mediaListener?.();
		expect(getTheme()).toBe("light");
		expect(isDark()).toBe(false);
	});

	it("carries upstream's stored theme over, once", async () => {
		localStorage.setItem(LEGACY_THEME_KEY, "dark");
		const migrateAppearance = vi.fn(async () => ({ appearance: "dark" }));
		(window as unknown as { openscreenFork: unknown }).openscreenFork = { migrateAppearance };
		startAppearance();
		expect(isDark()).toBe(true);
		await vi.waitFor(() => expect(localStorage.getItem(MIGRATED_KEY)).toBe("1"));
		expect(migrateAppearance).toHaveBeenCalledWith("dark");

		resetAppearanceForTests();
		startAppearance();
		expect(migrateAppearance).toHaveBeenCalledTimes(1);
		// From here on main decides, through the media query.
		expect(isDark()).toBe(false);
	});
});
