import type { StylePresetAppearance } from "@/lib/ai-edition/stylePresets";
import { resolveImageWallpaperUrl } from "@/lib/wallpaper";
import own from "./BrandPreset.module.css";

function backgroundOf(wallpaper: string): string {
	const isImage = wallpaper.startsWith("data:") || wallpaper.startsWith("/wallpapers/");
	if (!isImage) return wallpaper;
	const url = wallpaper.startsWith("data:") ? wallpaper : resolveImageWallpaperUrl(wallpaper);
	return `center / cover no-repeat url("${url}")`;
}

/** A miniature of the composition: background, inset, corners and shadow. Decorative. */
export function PresetThumbnail({ appearance }: { appearance: StylePresetAppearance }) {
	const ratio = /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(appearance.aspectRatio);
	// The compositor's padding (the recording is scaled to 1 - 0.4 * padding about the centre),
	// plus a fixed margin: at this size a few percent would hide the background that tells
	// presets apart.
	const inset = `${12 + appearance.padding * 0.2}%`;
	return (
		<span
			className={own.thumb}
			aria-hidden="true"
			style={{
				background: backgroundOf(appearance.wallpaper),
				aspectRatio: ratio ? `${ratio[1]} / ${ratio[2]}` : "16 / 9",
			}}
		>
			<span
				className={own.thumbScreen}
				style={{
					inset,
					borderRadius: Math.min(6, appearance.borderRadius / 12),
					boxShadow: `0 1px 4px rgb(0 0 0 / ${appearance.shadowIntensity * 0.6})`,
				}}
			/>
		</span>
	);
}
