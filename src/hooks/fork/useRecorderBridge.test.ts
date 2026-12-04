// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IDLE_RECORDER_STATUS, type RecorderCommand } from "@/lib/fork/recorder";
import { type RecorderBridgeOptions, useRecorderBridge } from "./useRecorderBridge";

function install() {
	let command: ((value: RecorderCommand) => void) | undefined;
	const api = {
		reportRecorderStatus: vi.fn(),
		recorderReady: vi.fn(),
		onRecorderCommand: (callback: (value: RecorderCommand) => void) => {
			command = callback;
			return () => undefined;
		},
	};
	(window as unknown as { openscreenFork: unknown }).openscreenFork = api;
	return { api, send: (value: RecorderCommand) => command?.(value) };
}

const options = (overrides: Partial<RecorderBridgeOptions> = {}): RecorderBridgeOptions => ({
	status: IDLE_RECORDER_STATUS,
	record: vi.fn(),
	toggleRecording: vi.fn(),
	togglePaused: vi.fn(),
	openSourceSelector: vi.fn(),
	refreshSource: vi.fn(async () => true),
	...overrides,
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("useRecorderBridge", () => {
	afterEach(() => {
		delete (window as unknown as { openscreenFork?: unknown }).openscreenFork;
	});

	it("does nothing outside the app", () => {
		expect(() => renderHook(() => useRecorderBridge(options()))).not.toThrow();
	});

	it("reports ready and the state", () => {
		const { api } = install();
		renderHook(() => useRecorderBridge(options()));
		expect(api.recorderReady).toHaveBeenCalled();
		expect(api.reportRecorderStatus).toHaveBeenCalledWith(IDLE_RECORDER_STATUS);
	});

	it("records with the selected source, or sends the user to pick one", async () => {
		const { send } = install();
		const given = options();
		renderHook(() => useRecorderBridge(given));
		send("start");
		await settle();
		expect(given.record).toHaveBeenLastCalledWith(true);
		send("record-after-pick");
		await settle();
		expect(given.record).toHaveBeenLastCalledWith(false);
	});

	it("ignores a start during a countdown, which would cancel it", async () => {
		const { send } = install();
		const given = options({ status: { ...IDLE_RECORDER_STATUS, countdown: true } });
		renderHook(() => useRecorderBridge(given));
		send("start");
		await settle();
		expect(given.record).not.toHaveBeenCalled();
		send("stop");
		await settle();
		expect(given.toggleRecording).toHaveBeenCalled();
	});
});
