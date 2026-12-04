import { toFileUrl } from "@/components/video-editor/projectPersistence";
import type { AxcutDocument } from "@/lib/ai-edition/schema";
import { useProjectStore, waitForDocumentSaves } from "@/lib/ai-edition/store/projectStore";
import { captureFromLegacyEditor } from "../brand/settings";
import { applyCapturePreferences, type SourceSize } from "./crop";
import { analyzeFrame, combineEdges, type EdgeReport } from "./detect";
import { sampleFrames } from "./sample";

export async function detectEdges(
	path: string,
): Promise<{ report: EdgeReport; source: SourceSize }> {
	const frames = await sampleFrames(toFileUrl(path), analyzeFrame);
	const report = combineEdges(frames);
	return { report, source: { width: frames[0].width, height: frames[0].height } };
}

/**
 * Applies the capture preferences to a recording just imported. Best effort: a recording that
 * cannot be read keeps its whole picture. Never an undo step, like the rest of the import.
 */
export async function applyCapturePreferencesToNewRecording(
	assetPath: string,
	detect: typeof detectEdges = detectEdges,
): Promise<void> {
	const start = useProjectStore.getState().document;
	const capture = captureFromLegacyEditor(start?.legacyEditor);
	if (!start || !capture || !(capture.cropEnabled || capture.edgeCorrection)) return;
	try {
		const { report, source } = await detect(assetPath);
		// Twice: another write of the import can land while the first is being prepared.
		for (let attempt = 0; attempt < 2; attempt += 1) {
			if ((await waitForDocumentSaves()) === "timeout") return;
			const live: AxcutDocument | null = useProjectStore.getState().document;
			if (!live || live.project.id !== start.project.id) return;
			const asset = live.assets.find((a) => a.originalPath === assetPath);
			if (!asset) return;
			const next = applyCapturePreferences(live, asset.id, source, report);
			if (next === live) return;
			await useProjectStore.getState().saveDocument(next, { history: false });
		}
	} catch (error) {
		console.warn("[recording] could not apply capture edge preferences:", error);
	}
}
