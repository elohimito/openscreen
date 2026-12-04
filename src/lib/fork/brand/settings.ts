// What a Brand Preset carries beyond an upstream style preset (fork feature): which groups it
// applies, auto zoom, export and capture preferences, and the camera's place and shadow.
// It travels as an optional, separately versioned `brand` section of the `.openscreenpreset`
// file, so upstream builds still read our presets and we still read theirs.
//
// The main process imports this: relative imports only, and only types from renderer modules.

import type { ExportFormat, ExportQuality, GifFrameRate, Mp4FrameRate } from "../../exporter/types";
import { isWebcamAnchor, type WebcamAnchor } from "../../projectDefaults";

export const BRAND_SCHEMA_VERSION = 1;

export const PRESET_GROUPS = ["visual", "cursorZoom", "webcam", "export", "capture"] as const;
export type PresetGroup = (typeof PRESET_GROUPS)[number];
/** What a preset without a `brand` section holds: exactly what upstream style presets apply. */
export const LOOK_GROUPS: readonly PresetGroup[] = ["visual", "cursorZoom", "webcam"];

export const EXPORT_FORMATS = ["mp4", "gif"] as const satisfies readonly ExportFormat[];
export const EXPORT_QUALITIES = [
	"medium",
	"good",
	"qhd",
	"source",
] as const satisfies readonly ExportQuality[];
export const MP4_FRAME_RATES = [24, 30, 60] as const satisfies readonly Mp4FrameRate[];
export const GIF_FRAME_RATES = [15, 20, 25, 30] as const satisfies readonly GifFrameRate[];

export const ZOOM_SCALE_MIN = 1.1;
export const ZOOM_SCALE_MAX = 5;
/** Source pixels. Enough for a window border or a title bar sliver, never half the picture. */
export const CROP_INSET_MAX = 500;

export interface BrandExport {
	format: ExportFormat;
	quality: ExportQuality;
	fps: Mp4FrameRate;
	gifFrameRate: GifFrameRate;
}

export interface BrandZoom {
	/** False switches auto zoom off for this look's recordings; true leaves the user's toggle. */
	autoZoom: boolean;
	/** The level auto zooms are created at; null keeps the level the suggestion picked. */
	scale: number | null;
	/** "Zoom follows the cursor" for every zoom. */
	followCursor: boolean;
}

export interface CropInsets {
	top: number;
	bottom: number;
	left: number;
	right: number;
}

export interface BrandCapture {
	/** The insets are applied to new recordings only when this is explicitly on. */
	cropEnabled: boolean;
	insets: CropInsets;
	/** Look for black capture edges on new recordings and trim them. */
	edgeCorrection: boolean;
}

export interface BrandSettings {
	version: typeof BRAND_SCHEMA_VERSION;
	groups: PresetGroup[];
	zoom: BrandZoom;
	webcam: { anchor: WebcamAnchor; shadow: number };
	export: BrandExport;
	capture: BrandCapture;
}

export const NO_INSETS: CropInsets = { top: 0, bottom: 0, left: 0, right: 0 };

export const DEFAULT_BRAND_SETTINGS: BrandSettings = {
	version: BRAND_SCHEMA_VERSION,
	groups: [...PRESET_GROUPS],
	zoom: { autoZoom: true, scale: null, followCursor: false },
	webcam: { anchor: "bottom-right", shadow: 0.6 },
	export: { format: "mp4", quality: "good", fps: 60, gifFrameRate: 15 },
	capture: { cropEnabled: false, insets: NO_INSETS, edgeCorrection: false },
};

type Fields = Record<string, unknown>;

const isRecord = (value: unknown): value is Fields =>
	typeof value === "object" && value !== null && !Array.isArray(value);

function section(source: Fields, key: string): Fields {
	const value = source[key];
	if (value === undefined) return {};
	if (!isRecord(value)) throw new TypeError(`Brand preset ${key} must be an object.`);
	return value;
}

function oneOf<T>(value: unknown, allowed: readonly T[], fallback: T, key: string): T {
	if (value === undefined) return fallback;
	if (!allowed.includes(value as T)) {
		throw new TypeError(`Brand preset ${key} must be one of: ${allowed.join(", ")}.`);
	}
	return value as T;
}

function flag(value: unknown, fallback: boolean, key: string): boolean {
	if (value === undefined) return fallback;
	if (typeof value !== "boolean") throw new TypeError(`Brand preset ${key} must be true or false.`);
	return value;
}

function bounded(value: unknown, fallback: number, min: number, max: number, key: string): number {
	if (value === undefined) return fallback;
	if (typeof value !== "number" || !Number.isFinite(value)) {
		throw new TypeError(`Brand preset ${key} must be a number.`);
	}
	return Math.min(max, Math.max(min, value));
}

export function readInsets(value: unknown): CropInsets {
	const source = isRecord(value) ? value : {};
	const read = (key: keyof CropInsets) =>
		Math.round(bounded(source[key], 0, 0, CROP_INSET_MAX, `capture.insets.${key}`));
	return { top: read("top"), bottom: read("bottom"), left: read("left"), right: read("right") };
}

export function readZoom(source: Fields): BrandZoom {
	const defaults = DEFAULT_BRAND_SETTINGS.zoom;
	return {
		autoZoom: flag(source.autoZoom, defaults.autoZoom, "zoom.autoZoom"),
		scale:
			source.scale === undefined || source.scale === null
				? null
				: bounded(source.scale, ZOOM_SCALE_MIN, ZOOM_SCALE_MIN, ZOOM_SCALE_MAX, "zoom.scale"),
		followCursor: flag(source.followCursor, defaults.followCursor, "zoom.followCursor"),
	};
}

export function readCapture(source: Fields): BrandCapture {
	const defaults = DEFAULT_BRAND_SETTINGS.capture;
	return {
		cropEnabled: flag(source.cropEnabled, defaults.cropEnabled, "capture.cropEnabled"),
		insets: readInsets(source.insets),
		edgeCorrection: flag(source.edgeCorrection, defaults.edgeCorrection, "capture.edgeCorrection"),
	};
}

export function readExport(source: Fields): BrandExport {
	const defaults = DEFAULT_BRAND_SETTINGS.export;
	return {
		format: oneOf(source.format, EXPORT_FORMATS, defaults.format, "export.format"),
		quality: oneOf(source.quality, EXPORT_QUALITIES, defaults.quality, "export.quality"),
		fps: oneOf<Mp4FrameRate>(source.fps, MP4_FRAME_RATES, defaults.fps, "export.fps"),
		gifFrameRate: oneOf<GifFrameRate>(
			source.gifFrameRate,
			GIF_FRAME_RATES,
			defaults.gifFrameRate,
			"export.gifFrameRate",
		),
	};
}

/**
 * Validates a `brand` section. A missing field takes its default, so a section written by an
 * earlier build of ours still reads; an ill-typed one is refused, and so is a newer version,
 * rather than applying half of what its author chose. Schema upgrades go here.
 */
export function parseBrandSettings(value: unknown): BrandSettings {
	if (!isRecord(value)) throw new TypeError("Brand preset section must be an object.");
	if (value.version !== BRAND_SCHEMA_VERSION) {
		throw new TypeError(
			`Unsupported brand preset version ${String(value.version)} (this build reads version ${BRAND_SCHEMA_VERSION}).`,
		);
	}
	if (value.groups !== undefined && !Array.isArray(value.groups)) {
		throw new TypeError("Brand preset groups must be a list.");
	}
	const groups = PRESET_GROUPS.filter((group) =>
		((value.groups as unknown[] | undefined) ?? PRESET_GROUPS).includes(group),
	);
	if (groups.length === 0) throw new TypeError("Brand preset applies nothing.");
	const webcam = section(value, "webcam");
	if (webcam.anchor !== undefined && !isWebcamAnchor(webcam.anchor)) {
		throw new TypeError("Brand preset webcam.anchor is not a camera position.");
	}
	return {
		version: BRAND_SCHEMA_VERSION,
		groups,
		zoom: readZoom(section(value, "zoom")),
		webcam: {
			anchor: (webcam.anchor as WebcamAnchor | undefined) ?? DEFAULT_BRAND_SETTINGS.webcam.anchor,
			shadow: bounded(webcam.shadow, DEFAULT_BRAND_SETTINGS.webcam.shadow, 0, 1, "webcam.shadow"),
		},
		export: readExport(section(value, "export")),
		capture: readCapture(section(value, "capture")),
	};
}

// ---- What a project keeps ------------------------------------------------------------------
// Applying a preset copies these into the project's own `legacyEditor`, so a project never
// refers back to the preset: editing or deleting the preset changes nothing in it.

export function brandExportFields(settings: BrandExport): Fields {
	return {
		exportFormat: settings.format,
		exportQuality: settings.quality,
		exportFps: settings.fps,
		gifFrameRate: settings.gifFrameRate,
	};
}

/** A project's stored export choices; only what it states, and only what is readable. */
export function exportFromLegacyEditor(legacyEditor: unknown): Partial<BrandExport> {
	if (!isRecord(legacyEditor)) return {};
	const pick = <T>(value: unknown, allowed: readonly T[]) =>
		allowed.includes(value as T) ? (value as T) : undefined;
	const found = {
		format: pick<ExportFormat>(legacyEditor.exportFormat, EXPORT_FORMATS),
		quality: pick<ExportQuality>(legacyEditor.exportQuality, EXPORT_QUALITIES),
		fps: pick<Mp4FrameRate>(legacyEditor.exportFps, MP4_FRAME_RATES),
		gifFrameRate: pick<GifFrameRate>(legacyEditor.gifFrameRate, GIF_FRAME_RATES),
	};
	return Object.fromEntries(Object.entries(found).filter(([, v]) => v !== undefined));
}

function lenient<T>(value: unknown, read: (source: Fields) => T): T | null {
	if (!isRecord(value)) return null;
	try {
		return read(value);
	} catch {
		return null;
	}
}

export function zoomFromLegacyEditor(legacyEditor: unknown): BrandZoom | null {
	return isRecord(legacyEditor) ? lenient(legacyEditor.brandZoom, readZoom) : null;
}

export function captureFromLegacyEditor(legacyEditor: unknown): BrandCapture | null {
	return isRecord(legacyEditor) ? lenient(legacyEditor.brandCapture, readCapture) : null;
}
