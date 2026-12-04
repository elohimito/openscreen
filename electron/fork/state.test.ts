import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_LIFECYCLE } from "../../src/lib/fork/preferences";
import { IDLE_RECORDER_STATUS } from "../../src/lib/fork/recorder";
import { PICKER_MODES_TTL_MS, setNextPickerModes, takePickerModes } from "./pickerModes";
import { FORK_SETTINGS_FILE, ForkPreferencesStore } from "./preferencesStore";
import { COMMAND_TTL_MS, effectiveStatus, RecorderLink } from "./recorderLink";

describe("ForkPreferencesStore", () => {
	let dir: string;
	beforeEach(() => {
		dir = mkdtempSync(path.join(os.tmpdir(), "fork-settings-"));
	});
	afterEach(() => rmSync(dir, { recursive: true, force: true }));

	it("persists across instances and leaves no temporary file", () => {
		new ForkPreferencesStore(dir).update({ appearance: "dark" });
		expect(new ForkPreferencesStore(dir).get().appearance).toBe("dark");
		expect(readdirSync(dir)).toEqual([FORK_SETTINGS_FILE]);
	});

	it("starts from the defaults over a corrupt file", () => {
		writeFileSync(path.join(dir, FORK_SETTINGS_FILE), "{not json");
		expect(new ForkPreferencesStore(dir).get().lifecycle).toEqual(DEFAULT_LIFECYCLE);
	});
});

describe("RecorderLink", () => {
	it("holds a command until the HUD is ready", () => {
		const link = new RecorderLink();
		const send = vi.fn();
		link.dispatch("start", null);
		link.ready({ id: 1, send });
		expect(send).toHaveBeenCalledWith("start");
		link.dispatch("stop", 1);
		expect(send).toHaveBeenLastCalledWith("stop");
	});

	it("does not start a recording long after it was asked for", () => {
		let now = 0;
		const link = new RecorderLink(() => now);
		const send = vi.fn();
		link.dispatch("start", null);
		now = COMMAND_TTL_MS + 1;
		link.ready({ id: 1, send });
		expect(send).not.toHaveBeenCalled();
	});

	it("waits for the new HUD instead of sending to the replaced one", () => {
		const link = new RecorderLink();
		const old = vi.fn();
		const next = vi.fn();
		link.ready({ id: 1, send: old });
		link.dispatch("start", 2);
		expect(old).not.toHaveBeenCalled();
		link.ready({ id: 2, send: next });
		expect(next).toHaveBeenCalledWith("start");
	});

	it("forgets the state of a HUD that is gone", () => {
		const link = new RecorderLink();
		link.report(1, { ...IDLE_RECORDER_STATUS, saving: true });
		expect(link.gone(2)).toBe(false);
		expect(link.gone(1)).toBe(true);
		expect(link.getStatus()).toEqual(IDLE_RECORDER_STATUS);
	});

	it("believes main about a take the HUD has not reported", () => {
		expect(
			effectiveStatus(IDLE_RECORDER_STATUS, { recording: true, preparing: false }).recording,
		).toBe(true);
		expect(
			effectiveStatus(IDLE_RECORDER_STATUS, { recording: false, preparing: true }).countdown,
		).toBe(true);
	});
});

describe("picker modes", () => {
	it("narrows one presentation only", () => {
		setNextPickerModes(["window"], 0);
		expect(takePickerModes(1)).toEqual(["window"]);
		expect(takePickerModes(2)).toEqual(["display", "window"]);
	});

	it("expires", () => {
		setNextPickerModes(["display"], 0);
		expect(takePickerModes(PICKER_MODES_TTL_MS + 1)).toEqual(["display", "window"]);
	});
});
