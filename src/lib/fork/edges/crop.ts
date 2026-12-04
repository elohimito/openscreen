// Capture insets as per-clip crop. The crop is what the editor, the preview and every export
// already apply to footage, cursor and zooms alike, and it never touches the recording file.

import { setClipCrop } from "@/lib/ai-edition/document/timeline";
import type { AxcutDocument } from "@/lib/ai-edition/schema";
import { getEditorSettings, patchEditorSettings } from "@/lib/ai-edition/store/editorSettings";
import { SETTING_BOUNDS } from "@/lib/projectDefaults";
import { type CropInsets, captureFromLegacyEditor, NO_INSETS } from "../brand/settings";
import type { EdgeReport } from "./detect";

export interface SourceSize {
	width: number;
	height: number;
}

/** Null for no insets, or for insets that would leave less than half the picture. */
export function insetsToCrop(insets: CropInsets, source: SourceSize) {
	const width = source.width - insets.left - insets.right;
	const height = source.height - insets.top - insets.bottom;
	if (!(source.width > 0 && source.height > 0)) return null;
	if (width < source.width / 2 || height < source.height / 2) return null;
	if (width === source.width && height === source.height) return null;
	return {
		x: insets.left / source.width,
		y: insets.top / source.height,
		width: width / source.width,
		height: height / source.height,
	};
}

export function cropToInsets(
	crop: { x: number; y: number; width: number; height: number } | undefined,
	source: SourceSize,
): CropInsets {
	if (!crop) return NO_INSETS;
	const left = Math.round(crop.x * source.width);
	const top = Math.round(crop.y * source.height);
	return {
		left,
		top,
		right: Math.max(0, Math.round((1 - crop.x - crop.width) * source.width)),
		bottom: Math.max(0, Math.round((1 - crop.y - crop.height) * source.height)),
	};
}

/** Sets the crop of every clip of one recording. `keepExisting` leaves cropped clips alone. */
export function cropAssetClips(
	document: AxcutDocument,
	assetId: string,
	insets: CropInsets,
	source: SourceSize,
	keepExisting = false,
): AxcutDocument {
	const crop = insetsToCrop(insets, source);
	return document.timeline.clips
		.filter((clip) => clip.assetId === assetId && !(keepExisting && clip.cropRegion))
		.reduce((next, clip) => setClipCrop(next, clip.id, crop), document);
}

/**
 * The corner roundness (px at the 1080 reference) that covers black window corners of
 * `radius` source pixels once the recording is scaled into the padded frame.
 */
export function roundnessToCover(radius: number, cropped: SourceSize, padding: number): number {
	const shortSide = Math.min(cropped.width, cropped.height);
	if (radius <= 0 || shortSide <= 0) return 0;
	const scale = (1080 * (1 - padding * 0.004)) / shortSide;
	return Math.min(SETTING_BOUNDS.borderRadius[1], Math.ceil(radius * scale) + 1);
}

/** Rounds the frame's corners at least enough to hide the window's. Needs padding or a frame. */
export function hideCorners(
	document: AxcutDocument,
	radius: number,
	cropped: SourceSize,
): AxcutDocument {
	const settings = getEditorSettings(document);
	if (settings.padding <= 0 && settings.frame === "none") return document;
	const needed = roundnessToCover(radius, cropped, settings.padding);
	return needed > settings.borderRadius
		? patchEditorSettings(document, { borderRadius: needed })
		: document;
}

/**
 * What a new recording gets from its project's capture preferences: the preset's insets when
 * they are switched on, widened by detected black edges when correction is on. A clip someone
 * already cropped is left alone.
 */
export function applyCapturePreferences(
	document: AxcutDocument,
	assetId: string,
	source: SourceSize,
	report: EdgeReport | null,
): AxcutDocument {
	const capture = captureFromLegacyEditor(document.legacyEditor);
	if (!capture) return document;
	const manual = capture.cropEnabled ? capture.insets : NO_INSETS;
	const found = capture.edgeCorrection && report ? report.insets : NO_INSETS;
	const insets = {
		top: Math.max(manual.top, found.top),
		bottom: Math.max(manual.bottom, found.bottom),
		left: Math.max(manual.left, found.left),
		right: Math.max(manual.right, found.right),
	};
	const cropped = cropAssetClips(document, assetId, insets, source, true);
	if (!capture.edgeCorrection || !report || report.cornerRadius <= 0) return cropped;
	return hideCorners(cropped, report.cornerRadius, {
		width: source.width - insets.left - insets.right,
		height: source.height - insets.top - insets.bottom,
	});
}
