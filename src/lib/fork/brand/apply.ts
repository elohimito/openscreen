// Renderer half of Brand Presets: reading one out of the open project and patching one in.

import type {
	EditorSettingsPatch,
	EditorSettingsSnapshot,
} from "@/lib/ai-edition/store/editorSettings";
import type { StylePresetAppearance } from "@/lib/ai-edition/stylePresets";
import { stylePresetPatch } from "@/lib/ai-edition/stylePresetsEditor";
import {
	BRAND_SCHEMA_VERSION,
	type BrandSettings,
	brandExportFields,
	captureFromLegacyEditor,
	DEFAULT_BRAND_SETTINGS,
	exportFromLegacyEditor,
	LOOK_GROUPS,
	PRESET_GROUPS,
	type PresetGroup,
	zoomFromLegacyEditor,
} from "./settings";

/** The brand section for "save as preset": the project's own choices, defaults elsewhere. */
export function brandFromProject(
	settings: EditorSettingsSnapshot,
	legacyEditor: unknown,
	groups: readonly PresetGroup[] = PRESET_GROUPS,
): BrandSettings {
	const defaults = DEFAULT_BRAND_SETTINGS;
	return {
		version: BRAND_SCHEMA_VERSION,
		groups: [...groups],
		zoom: {
			...(zoomFromLegacyEditor(legacyEditor) ?? defaults.zoom),
			followCursor: settings.autoFocusAll,
		},
		webcam: { anchor: settings.webcamAnchor, shadow: settings.webcamShadowIntensity },
		export: { ...defaults.export, ...exportFromLegacyEditor(legacyEditor) },
		capture: captureFromLegacyEditor(legacyEditor) ?? defaults.capture,
	};
}

export function presetGroups(brand: BrandSettings | undefined): readonly PresetGroup[] {
	return brand?.groups ?? LOOK_GROUPS;
}

type Patch = EditorSettingsPatch & Record<string, unknown>;

const VISUAL_KEYS = [
	"wallpaper",
	"wallpaperMotion",
	"frame",
	"frameTheme",
	"aspectRatio",
	"shadowIntensity",
	"backgroundBlur",
	"motionBlurAmount",
	"depthOfField",
	"borderRadius",
	"padding",
] as const;

const WEBCAM_KEYS = [
	"webcamLayoutPreset",
	"webcamMaskShape",
	"webcamRoundness",
	"webcamMirrored",
	"webcamReactiveZoom",
	"webcamSizePreset",
	"webcamBackgroundMode",
	"webcamWallpaper",
	"webcamBlurIntensity",
] as const;

/**
 * One settings patch, so applying is one undo step. It names settings only: clips, zoom
 * regions, trims, annotations and audio are not reachable from here.
 */
export function brandPresetPatch(
	preset: { appearance: StylePresetAppearance; brand?: BrandSettings },
	groups: readonly PresetGroup[] = presetGroups(preset.brand),
): Patch {
	const full = stylePresetPatch(preset.appearance) as Patch;
	const brand = preset.brand;
	const wanted = new Set(groups);
	const patch: Patch = {};
	const copy = (keys: readonly string[]) => {
		for (const key of keys) patch[key] = full[key];
	};
	if (wanted.has("visual")) copy(VISUAL_KEYS);
	if (wanted.has("cursorZoom")) {
		copy(["cursor", "cursorAutoHide"]);
		if (brand) {
			patch.autoFocusAll = brand.zoom.followCursor;
			patch.brandZoom = brand.zoom;
		}
	}
	if (wanted.has("webcam")) {
		copy(WEBCAM_KEYS);
		if (brand) {
			patch.webcamAnchor = brand.webcam.anchor;
			patch.webcamShadowIntensity = brand.webcam.shadow;
		}
	}
	if (brand && wanted.has("export")) Object.assign(patch, brandExportFields(brand.export));
	if (brand && wanted.has("capture")) patch.brandCapture = brand.capture;
	return patch;
}
