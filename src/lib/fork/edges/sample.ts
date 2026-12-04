// Reads frames out of a recording in the renderer, one at a time, so only one is held.

import type { Frame } from "./detect";

const TIMEOUT_MS = 8000;
const SAMPLE_COUNT = 7;

function once(video: HTMLVideoElement, event: "loadeddata" | "seeked"): Promise<void> {
	return new Promise((resolve, reject) => {
		const done = (ok: boolean) => {
			clearTimeout(timer);
			video.removeEventListener(event, passed);
			video.removeEventListener("error", failed);
			if (ok) resolve();
			else reject(new Error(`Could not read the recording (${event}).`));
		};
		const passed = () => done(true);
		const failed = () => done(false);
		const timer = setTimeout(failed, TIMEOUT_MS);
		video.addEventListener(event, passed);
		video.addEventListener("error", failed);
	});
}

/** Calls `visit` with frames spread over the recording and returns what it returned. */
export async function sampleFrames<T>(
	url: string,
	visit: (frame: Frame, canvas: HTMLCanvasElement) => T,
	count = SAMPLE_COUNT,
): Promise<T[]> {
	const video = document.createElement("video");
	video.muted = true;
	video.preload = "auto";
	const canvas = document.createElement("canvas");
	try {
		const loaded = once(video, "loadeddata");
		video.src = url;
		await loaded;
		canvas.width = video.videoWidth;
		canvas.height = video.videoHeight;
		const context = canvas.getContext("2d", { willReadFrequently: true });
		if (!context || canvas.width === 0) throw new Error("Could not read the recording.");
		// A WebM take can report no duration; its first frame is then all there is to read.
		const duration = Number.isFinite(video.duration) ? video.duration : 0;
		const results: T[] = [];
		for (let i = 0; i < count; i += 1) {
			if (duration > 0) {
				const seeked = once(video, "seeked");
				video.currentTime = (duration * (i + 0.5)) / count;
				await seeked;
			}
			context.drawImage(video, 0, 0);
			const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
			results.push(visit({ width: canvas.width, height: canvas.height, data }, canvas));
		}
		return results;
	} finally {
		video.removeAttribute("src");
		video.load();
	}
}
