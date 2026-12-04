// The recorder state the HUD reports to the main process, for the menu bar and the global
// shortcuts. The HUD owns the take (useScreenRecorder); nothing here records.

export interface RecorderStatus {
	recording: boolean;
	paused: boolean;
	saving: boolean;
	countdown: boolean;
	canPause: boolean;
	elapsedSeconds: number;
}

export const IDLE_RECORDER_STATUS: RecorderStatus = {
	recording: false,
	paused: false,
	saving: false,
	countdown: false,
	canPause: false,
	elapsedSeconds: 0,
};

export type RecorderCommand =
	| "start"
	| "stop"
	| "toggle-pause"
	| "record-after-pick"
	| "open-selector";

export type RecorderPhase = "idle" | "countdown" | "recording" | "paused" | "saving";

export function recorderPhase(status: RecorderStatus): RecorderPhase {
	if (status.recording) return status.paused ? "paused" : "recording";
	if (status.countdown) return "countdown";
	if (status.saving) return "saving";
	return "idle";
}

export function commandAllowed(command: RecorderCommand, status: RecorderStatus): boolean {
	const phase = recorderPhase(status);
	switch (command) {
		case "start":
		case "record-after-pick":
		case "open-selector":
			return phase === "idle";
		case "stop":
			return phase === "recording" || phase === "paused" || phase === "countdown";
		case "toggle-pause":
			return (phase === "recording" || phase === "paused") && status.canPause;
	}
}

export function parseRecorderStatus(value: unknown): RecorderStatus {
	const raw = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
	const seconds = raw.elapsedSeconds;
	return {
		recording: raw.recording === true,
		paused: raw.paused === true,
		saving: raw.saving === true,
		countdown: raw.countdown === true,
		canPause: raw.canPause === true,
		elapsedSeconds:
			typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
				? Math.floor(seconds)
				: 0,
	};
}

export function formatElapsed(totalSeconds: number): string {
	const seconds = Math.max(0, Math.floor(totalSeconds));
	const pad = (value: number) => String(value).padStart(2, "0");
	const hours = Math.floor(seconds / 3600);
	const tail = `${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`;
	return hours > 0 ? `${hours}:${tail}` : tail;
}
