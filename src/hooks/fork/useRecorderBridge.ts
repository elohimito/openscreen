// Connects the recording HUD to the menu bar and the global shortcuts: reports the
// recorder's state to main and runs the commands that come back, through the same
// handlers the HUD's own buttons use.

import { useEffect, useRef } from "react";
import { forkApi } from "@/lib/fork/bridge";
import { commandAllowed, type RecorderCommand, type RecorderStatus } from "@/lib/fork/recorder";

export interface RecorderBridgeOptions {
	status: RecorderStatus;
	/** The HUD's Record button, told whether a source is selected. */
	record(sourceSelected: boolean): void;
	/** Stops a take, or cancels its countdown. */
	toggleRecording(): void;
	togglePaused(): void;
	openSourceSelector(): void;
	/** Reads the selected source afresh, and shows it. */
	refreshSource(): Promise<boolean>;
}

export function useRecorderBridge(options: RecorderBridgeOptions): void {
	const latest = useRef(options);
	latest.current = options;

	const { recording, paused, saving, countdown, canPause, elapsedSeconds } = options.status;
	useEffect(() => {
		forkApi()?.reportRecorderStatus({
			recording,
			paused,
			saving,
			countdown,
			canPause,
			elapsedSeconds,
		});
	}, [recording, paused, saving, countdown, canPause, elapsedSeconds]);

	useEffect(() => {
		const api = forkApi();
		if (!api) return;
		const run = async (command: RecorderCommand) => {
			// Asked against the state as it is now: main's view can be a moment old.
			if (!commandAllowed(command, latest.current.status)) return;
			switch (command) {
				case "start":
				case "record-after-pick": {
					const selected = await latest.current.refreshSource();
					if (!commandAllowed(command, latest.current.status)) return;
					latest.current.record(command === "start" && selected);
					break;
				}
				case "stop":
					latest.current.toggleRecording();
					break;
				case "toggle-pause":
					latest.current.togglePaused();
					break;
				case "open-selector":
					latest.current.openSourceSelector();
					break;
			}
		};
		const unsubscribe = api.onRecorderCommand((command) => {
			run(command).catch((error) => console.warn("[recorder-bridge] command failed:", error));
		});
		api.recorderReady();
		return unsubscribe;
	}, []);
}
