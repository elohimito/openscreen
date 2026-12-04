// The `legacyEditor` a new project starts with when the default preset is a Brand Preset.
// Main-process safe, like settings.ts.

import { type StylePresetAppearance, stylePresetLegacyEditor } from "../../ai-edition/stylePresets";
import { type BrandSettings, brandExportFields, type PresetGroup } from "./settings";

const GROUP_OF_KEY = (key: string): PresetGroup => {
	if (key === "autoFocusAll" || key.startsWith("cursor")) return "cursorZoom";
	if (key.startsWith("webcam")) return "webcam";
	return "visual";
};

/**
 * Only the groups the preset applies; the rest stays at the factory defaults. Unlike an
 * upstream style preset, a Brand Preset's visual group includes the aspect ratio.
 */
export function brandNewProjectLegacyEditor(
	appearance: StylePresetAppearance,
	brand: BrandSettings,
): Record<string, unknown> {
	const look: Record<string, unknown> = {
		...stylePresetLegacyEditor(appearance),
		aspectRatio: appearance.aspectRatio,
		webcamAnchor: brand.webcam.anchor,
		webcamShadowIntensity: brand.webcam.shadow,
		autoFocusAll: brand.zoom.followCursor,
	};
	const legacy = Object.fromEntries(
		Object.entries(look).filter(([key]) => brand.groups.includes(GROUP_OF_KEY(key))),
	);
	if (brand.groups.includes("cursorZoom")) legacy.brandZoom = brand.zoom;
	if (brand.groups.includes("export")) Object.assign(legacy, brandExportFields(brand.export));
	if (brand.groups.includes("capture")) legacy.brandCapture = brand.capture;
	return legacy;
}
