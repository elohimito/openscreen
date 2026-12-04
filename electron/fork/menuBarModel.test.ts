import type { MenuItemConstructorOptions } from "electron";
import { describe, expect, it, vi } from "vitest";
import { IDLE_RECORDER_STATUS, type RecorderStatus } from "../../src/lib/fork/recorder";
import { buildMenuBarTemplate, type MenuBarActions, menuBarTitle } from "./menuBarModel";

const label = (key: string, vars?: Record<string, string>) =>
	vars?.time ? `${key} ${vars.time}` : key;

function build(status: RecorderStatus, displays = 1) {
	const actions = {
		recordScreen: vi.fn(),
		selectPreset: vi.fn(),
		quit: vi.fn(),
	} as unknown as MenuBarActions;
	const items = buildMenuBarTemplate(
		{
			status,
			presets: [{ id: "brand", name: "Brand", selected: true }],
			projects: [],
			displays: Array.from({ length: displays }, (_, index) => ({
				id: String(index),
				name: `Display ${index}`,
			})),
			extraItems: [{ label: "extra" }],
		},
		actions,
		label,
	);
	return { items, actions, labels: items.map((item) => item.label).filter(Boolean) };
}

const submenu = (items: MenuItemConstructorOptions[], name: string) =>
	items.find((item) => item.label === name)?.submenu as MenuItemConstructorOptions[];

const recording = {
	...IDLE_RECORDER_STATUS,
	recording: true,
	canPause: true,
	elapsedSeconds: 65,
};

describe("menu bar menu", () => {
	it("offers recording, presets and projects when idle, and no area recording", () => {
		const { labels, items } = build(IDLE_RECORDER_STATUS);
		expect(labels).toEqual([
			"menu.statusIdle",
			"menu.startRecording",
			"menu.recordScreen",
			"menu.recordWindow",
			"menu.brandPreset",
			"menu.openMain",
			"menu.openLatest",
			"menu.recentProjects",
			"menu.settings",
			"extra",
			"menu.quit",
		]);
		expect(submenu(items, "menu.recentProjects")).toEqual([
			{ label: "menu.noProjects", enabled: false },
		]);
	});

	it("marks the chosen preset and includes None", () => {
		const { items } = build(IDLE_RECORDER_STATUS);
		expect(submenu(items, "menu.brandPreset").map((item) => [item.label, item.checked])).toEqual([
			["menu.presetNone", false],
			["Brand", true],
		]);
	});

	it("lists displays when there are several", () => {
		const { items, actions } = build(IDLE_RECORDER_STATUS, 2);
		const entry = submenu(items, "menu.recordScreen")[1];
		(entry.click as () => void)();
		expect(actions.recordScreen).toHaveBeenCalledWith("1");
	});

	it("shows only the take's controls while recording, and always Quit", () => {
		expect(build(recording).labels).toEqual([
			"menu.statusRecording 01:05",
			"menu.pause",
			"menu.stopRecording",
			"menu.openMain",
			"menu.settings",
			"menu.quit",
		]);
		expect(build({ ...recording, paused: true }).labels).toContain("menu.resume");
		expect(build({ ...recording, canPause: false }).labels).not.toContain("menu.pause");
		expect(build({ ...IDLE_RECORDER_STATUS, saving: true }).labels).not.toContain(
			"menu.stopRecording",
		);
	});

	it("puts the clock beside the icon only during a take", () => {
		expect(menuBarTitle(IDLE_RECORDER_STATUS, label)).toBe("");
		expect(menuBarTitle(recording, label)).toBe(" 01:05");
		expect(menuBarTitle({ ...recording, paused: true }, label)).toBe(" menu.pausedTitle 01:05");
	});
});
