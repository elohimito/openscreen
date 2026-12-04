import { describe, expect, it } from "vitest";
import {
	commandAllowed,
	formatElapsed,
	IDLE_RECORDER_STATUS,
	parseRecorderStatus,
	recorderPhase,
} from "./recorder";
import { latestRecordingName } from "./recordings";

const recording = { ...IDLE_RECORDER_STATUS, recording: true, canPause: true };

describe("recorder status", () => {
	it("names the phase", () => {
		expect(recorderPhase(IDLE_RECORDER_STATUS)).toBe("idle");
		expect(recorderPhase({ ...IDLE_RECORDER_STATUS, countdown: true })).toBe("countdown");
		expect(recorderPhase({ ...recording, paused: true })).toBe("paused");
		expect(recorderPhase({ ...IDLE_RECORDER_STATUS, saving: true })).toBe("saving");
	});

	it("never starts a second take, and leaves a save alone", () => {
		for (const status of [
			recording,
			{ ...IDLE_RECORDER_STATUS, countdown: true },
			{ ...IDLE_RECORDER_STATUS, saving: true },
		]) {
			expect(commandAllowed("start", status)).toBe(false);
			expect(commandAllowed("record-after-pick", status)).toBe(false);
		}
		expect(commandAllowed("stop", { ...IDLE_RECORDER_STATUS, saving: true })).toBe(false);
		expect(commandAllowed("stop", IDLE_RECORDER_STATUS)).toBe(false);
	});

	it("pauses only where the recorder can", () => {
		expect(commandAllowed("toggle-pause", recording)).toBe(true);
		expect(commandAllowed("toggle-pause", { ...recording, canPause: false })).toBe(false);
	});

	it("reads an untrusted report defensively", () => {
		expect(parseRecorderStatus({ recording: 1, elapsedSeconds: Number.NaN })).toEqual(
			IDLE_RECORDER_STATUS,
		);
		expect(parseRecorderStatus({ recording: true, elapsedSeconds: 4.9 }).elapsedSeconds).toBe(4);
	});

	it("formats the clock", () => {
		expect(formatElapsed(5)).toBe("00:05");
		expect(formatElapsed(3723)).toBe("1:02:03");
	});
});

describe("latestRecordingName", () => {
	it("picks the newest take and skips sidecars", () => {
		expect(
			latestRecordingName([
				"recording-100.mp4",
				"recording-300.webm",
				"recording-400-webcam.webm",
				"recording-500.mp4.cursor.json",
				"holiday.mp4",
				"recording-200.mov",
			]),
		).toBe("recording-300.webm");
		expect(latestRecordingName([])).toBeNull();
	});
});
