// The main process' line to the recording HUD: commands go to it, its state comes back.
// A command sent while the HUD is still being built waits for it to report ready.

import {
	IDLE_RECORDER_STATUS,
	type RecorderCommand,
	type RecorderStatus,
} from "../../src/lib/fork/recorder";

export interface RecorderTarget {
	id: number;
	send(command: RecorderCommand): void;
}

/** A command older than this is dropped: nobody expects a recording to start minutes later. */
export const COMMAND_TTL_MS = 15_000;

export class RecorderLink {
	private target: RecorderTarget | null = null;
	private queued: { command: RecorderCommand; at: number } | null = null;
	private status: RecorderStatus = IDLE_RECORDER_STATUS;
	private statusFrom: number | null = null;

	constructor(private readonly now: () => number = Date.now) {}

	ready(target: RecorderTarget): void {
		this.target = target;
		const queued = this.queued;
		this.queued = null;
		if (queued && this.now() - queued.at <= COMMAND_TTL_MS) target.send(queued.command);
	}

	report(senderId: number, status: RecorderStatus): void {
		this.statusFrom = senderId;
		this.status = status;
	}

	/** The HUD with this id is gone. True when that changed the state. */
	gone(senderId: number): boolean {
		if (this.target?.id === senderId) this.target = null;
		if (this.statusFrom !== senderId) return false;
		this.statusFrom = null;
		this.status = IDLE_RECORDER_STATUS;
		return true;
	}

	/** Sends to the current HUD now, or keeps the latest command until it reports ready. */
	dispatch(command: RecorderCommand, currentHudId: number | null): void {
		if (this.target && this.target.id === currentHudId) this.target.send(command);
		else this.queued = { command, at: this.now() };
	}

	getStatus(): RecorderStatus {
		return this.status;
	}
}

/**
 * The HUD's report combined with what main knows by itself: a take is running even when
 * the HUD has not said so yet (or is not the one who started it, as with an MCP take).
 */
export function effectiveStatus(
	reported: RecorderStatus,
	main: { recording: boolean; preparing: boolean },
): RecorderStatus {
	if (main.recording && !reported.recording) {
		return { ...reported, recording: true, countdown: false, canPause: false };
	}
	if (main.preparing && !reported.recording) return { ...reported, countdown: true };
	return reported;
}
