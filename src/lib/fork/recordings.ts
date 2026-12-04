// Finding the newest take among the files of a recordings folder.

const SCREEN_TAKE = /^recording-(\d+)\.(mp4|webm|mov)$/i;

/** The newest screen recording by its id (a timestamp). Webcam sidecars do not match. */
export function latestRecordingName(fileNames: readonly string[]): string | null {
	let best: { name: string; id: number } | null = null;
	for (const name of fileNames) {
		const match = SCREEN_TAKE.exec(name);
		if (!match) continue;
		const id = Number(match[1]);
		if (!best || id > best.id) best = { name, id };
	}
	return best?.name ?? null;
}
