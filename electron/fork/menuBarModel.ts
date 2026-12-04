// The macOS menu bar menu, as data: which items show in which recorder state. Built fresh
// each time the icon is clicked, so presets, projects and the elapsed time are current.

import type { MenuItemConstructorOptions } from "electron";
import {
	commandAllowed,
	formatElapsed,
	type RecorderStatus,
	recorderPhase,
} from "../../src/lib/fork/recorder";

export interface MenuBarData {
	status: RecorderStatus;
	presets: { id: string; name: string; selected: boolean }[];
	projects: { id: string; title: string }[];
	displays: { id: string; name: string }[];
	/** Upstream's own tray entries (About, diagnostics, permissions…), idle only. */
	extraItems: MenuItemConstructorOptions[];
}

export interface MenuBarActions {
	recordScreen(displayId: string | null): void;
	recordWindow(): void;
	startRecording(): void;
	stopRecording(): void;
	togglePause(): void;
	selectPreset(id: string | null): void;
	openMainWindow(): void;
	openLatestRecording(): void;
	openProject(id: string): void;
	openSettings(): void;
	quit(): void;
}

export type MenuLabel = (key: string, vars?: Record<string, string>) => string;

/** The text beside the menu bar icon: the take's clock, nothing when idle. */
export function menuBarTitle(status: RecorderStatus, label: MenuLabel): string {
	const time = formatElapsed(status.elapsedSeconds);
	switch (recorderPhase(status)) {
		case "recording":
			return ` ${time}`;
		case "paused":
			return ` ${label("menu.pausedTitle", { time })}`;
		default:
			return "";
	}
}

export function menuBarStatusLabel(status: RecorderStatus, label: MenuLabel): string {
	const time = formatElapsed(status.elapsedSeconds);
	switch (recorderPhase(status)) {
		case "recording":
			return label("menu.statusRecording", { time });
		case "paused":
			return label("menu.statusPaused", { time });
		case "countdown":
			return label("menu.statusCountdown");
		case "saving":
			return label("menu.statusSaving");
		default:
			return label("menu.statusIdle");
	}
}

export function buildMenuBarTemplate(
	data: MenuBarData,
	actions: MenuBarActions,
	label: MenuLabel,
): MenuItemConstructorOptions[] {
	const { status } = data;
	const phase = recorderPhase(status);
	const idle = phase === "idle";
	const separator: MenuItemConstructorOptions = { type: "separator" };
	const items: MenuItemConstructorOptions[] = [
		{ label: menuBarStatusLabel(status, label), enabled: false },
		separator,
	];

	if (idle) {
		items.push(
			{ label: label("menu.startRecording"), click: () => actions.startRecording() },
			data.displays.length > 1
				? {
						label: label("menu.recordScreen"),
						submenu: data.displays.map((display) => ({
							label: display.name,
							click: () => actions.recordScreen(display.id),
						})),
					}
				: { label: label("menu.recordScreen"), click: () => actions.recordScreen(null) },
			{ label: label("menu.recordWindow"), click: () => actions.recordWindow() },
			{
				label: label("menu.brandPreset"),
				submenu: [
					{
						label: label("menu.presetNone"),
						type: "radio",
						checked: !data.presets.some((preset) => preset.selected),
						click: () => actions.selectPreset(null),
					},
					...data.presets.map(
						(preset): MenuItemConstructorOptions => ({
							label: preset.name,
							type: "radio",
							checked: preset.selected,
							click: () => actions.selectPreset(preset.id),
						}),
					),
				],
			},
		);
	} else {
		if (commandAllowed("toggle-pause", status)) {
			items.push({
				label: label(phase === "paused" ? "menu.resume" : "menu.pause"),
				click: () => actions.togglePause(),
			});
		}
		if (commandAllowed("stop", status)) {
			items.push({ label: label("menu.stopRecording"), click: () => actions.stopRecording() });
		}
	}

	items.push(separator, { label: label("menu.openMain"), click: () => actions.openMainWindow() });
	if (idle) {
		items.push(
			{ label: label("menu.openLatest"), click: () => actions.openLatestRecording() },
			{
				label: label("menu.recentProjects"),
				submenu:
					data.projects.length > 0
						? data.projects.map((project) => ({
								label: project.title,
								click: () => actions.openProject(project.id),
							}))
						: [{ label: label("menu.noProjects"), enabled: false }],
			},
		);
	}
	items.push({
		label: label("menu.settings"),
		accelerator: "Command+,",
		click: () => actions.openSettings(),
	});
	if (idle && data.extraItems.length > 0) items.push(separator, ...data.extraItems);
	items.push(separator, { label: label("menu.quit"), click: () => actions.quit() });
	return items;
}
