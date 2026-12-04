// Edits a Brand Preset, or builds one from scratch, without touching the open project.

import { type ReactNode, useState } from "react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useScopedT } from "@/contexts/I18nContext";
import {
	type StylePreset,
	type StylePresetAppearance,
	sanitizeStylePresetName,
} from "@/lib/ai-edition/stylePresets";
import { factoryStylePresetAppearance } from "@/lib/ai-edition/stylePresetsEditor";
import { ZOOM_DEPTH_SCALES } from "@/lib/ai-edition/timeline/zoom-scale";
import {
	type BrandSettings,
	CROP_INSET_MAX,
	DEFAULT_BRAND_SETTINGS,
	EXPORT_FORMATS,
	EXPORT_QUALITIES,
	GIF_FRAME_RATES,
	LOOK_GROUPS,
	MP4_FRAME_RATES,
	PRESET_GROUPS,
	type PresetGroup,
} from "@/lib/fork/brand/settings";
import {
	RECORDING_FRAMES,
	SETTING_BOUNDS,
	WEBCAM_ANCHORS,
	type WebcamAnchor,
} from "@/lib/projectDefaults";
import { ASPECT_RATIO_PRESETS, type AspectRatio } from "@/utils/aspectRatioUtils";
import { ModalShell } from "../ai-edition/Modals";
import styles from "../ai-edition/NewEditorShell.module.css";
import {
	SliderCell,
	Toggle,
	useWallpaperFileInput,
	WallpaperPicker,
} from "../ai-edition/RightPanes";
import own from "./BrandPreset.module.css";
import { PresetThumbnail } from "./PresetThumbnail";

export interface PresetDraft {
	name: string;
	appearance: StylePresetAppearance;
	brand: BrandSettings;
}

export function draftFrom(preset?: StylePreset): PresetDraft {
	return {
		name: preset?.name ?? "",
		appearance: preset?.appearance ?? factoryStylePresetAppearance(),
		brand: preset
			? (preset.brand ?? { ...DEFAULT_BRAND_SETTINGS, groups: [...LOOK_GROUPS] })
			: DEFAULT_BRAND_SETTINGS,
	};
}

export const GROUP_LABEL_KEYS: Record<PresetGroup, string> = {
	visual: "brandPresets.groupVisual",
	cursorZoom: "brandPresets.groupCursorZoom",
	webcam: "brandPresets.groupWebcam",
	export: "brandPresets.groupExport",
	capture: "brandPresets.groupCapture",
};

const FRAME_LABEL_KEYS = {
	none: "effects.windowNone",
	window: "effects.frameWindow",
	laptop: "effects.frameLaptop",
	phone: "effects.framePhone",
	monitor: "effects.frameScreen",
} as const;

const anchorLabelKey = (anchor: WebcamAnchor) =>
	`layout.anchors.${anchor.replace(/-(\w)/, (_, letter: string) => letter.toUpperCase())}`;

const ZOOM_LEVELS = [...new Set([...Object.values(ZOOM_DEPTH_SCALES), 1.6, 1.75])].sort(
	(a, b) => a - b,
);

function Select<T extends string | number>({
	label,
	value,
	options,
	onChange,
}: {
	label: string;
	value: T;
	options: ReadonlyArray<{ value: T; label: string }>;
	onChange: (next: T) => void;
}) {
	return (
		<label className={own.row}>
			<span>{label}</span>
			<select
				className={styles.control}
				value={String(value)}
				onChange={(e) => {
					const picked = options.find((o) => String(o.value) === e.target.value);
					if (picked) onChange(picked.value);
				}}
			>
				{options.map((o) => (
					<option key={String(o.value)} value={String(o.value)}>
						{o.label}
					</option>
				))}
			</select>
		</label>
	);
}

function Switch({
	label,
	checked,
	onChange,
}: {
	label: string;
	checked: boolean;
	onChange: (next: boolean) => void;
}) {
	return (
		<div className={own.row}>
			<span>{label}</span>
			<Toggle ariaLabel={label} checked={checked} onChange={onChange} />
		</div>
	);
}

function Section({ title, children }: { title: string; children: ReactNode }) {
	return (
		<section>
			<h3 className={own.section}>{title}</h3>
			{children}
		</section>
	);
}

export function BrandPresetDialog({
	title,
	initial,
	onClose,
	onSave,
}: {
	title: string;
	initial: PresetDraft;
	onClose: () => void;
	/** Rejects with a message to show; resolving closes the dialog. */
	onSave: (draft: PresetDraft) => Promise<void>;
}) {
	const ts = useScopedT("settings");
	const te = useScopedT("editor");
	const tc = useScopedT("common");
	const [draft, setDraft] = useState(initial);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const { appearance, brand } = draft;

	const look = (patch: Partial<StylePresetAppearance>) =>
		setDraft((d) => ({ ...d, appearance: { ...d.appearance, ...patch } }));
	const cursor = (patch: Partial<StylePresetAppearance["cursor"]>) =>
		setDraft((d) => ({
			...d,
			appearance: { ...d.appearance, cursor: { ...d.appearance.cursor, ...patch } },
		}));
	const extra = <K extends "zoom" | "webcam" | "export" | "capture">(
		key: K,
		patch: Partial<BrandSettings[K]>,
	) => setDraft((d) => ({ ...d, brand: { ...d.brand, [key]: { ...d.brand[key], ...patch } } }));

	const { pick, input } = useWallpaperFileInput((dataUrl) => look({ wallpaper: dataUrl }));

	const slider = (
		label: string,
		value: number,
		bound: keyof typeof SETTING_BOUNDS,
		onChange: (next: number) => void,
		step = 1,
		suffix = "",
		scale = 1,
	) => (
		<SliderCell
			label={label}
			value={value * scale}
			min={SETTING_BOUNDS[bound][0] * scale}
			max={SETTING_BOUNDS[bound][1] * scale}
			step={step}
			suffix={suffix}
			showValue
			decimals={step < 1 ? 1 : 0}
			onChange={(v) => onChange(v / scale)}
			// Nothing to commit: the draft is saved as a whole.
			onCommit={() => undefined}
		/>
	);

	const save = async () => {
		let name: string;
		try {
			name = sanitizeStylePresetName(draft.name);
		} catch {
			setError(ts("stylePresets.nameRequired"));
			return;
		}
		setBusy(true);
		setError(null);
		try {
			await onSave({ ...draft, name });
		} catch (failure) {
			setError(failure instanceof Error ? failure.message : String(failure));
			setBusy(false);
		}
	};

	return (
		<TooltipProvider>
			<ModalShell
				open
				wide
				title={title}
				onClose={onClose}
				closeOnBackdrop={false}
				footer={
					<>
						<button type="button" className={styles.rowAction} onClick={onClose}>
							{tc("actions.cancel")}
						</button>
						<button
							type="button"
							className={styles.rowAction}
							disabled={busy || brand.groups.length === 0}
							onClick={() => void save()}
						>
							{tc("actions.save")}
						</button>
					</>
				}
			>
				<div className={own.preview}>
					<PresetThumbnail appearance={appearance} />
				</div>
				<div className={own.form}>
					{error ? (
						<p className={own.error} role="alert">
							{error}
						</p>
					) : null}
					<label className={own.row}>
						<span>{ts("stylePresets.namePlaceholder")}</span>
						<input
							type="text"
							className={styles.control}
							data-autofocus
							value={draft.name}
							onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
						/>
					</label>
					<Section title={ts("brandPresets.includes")}>
						<div className={own.groups}>
							{PRESET_GROUPS.map((group) => (
								<label key={group}>
									<input
										type="checkbox"
										checked={brand.groups.includes(group)}
										onChange={(e) =>
											setDraft((d) => ({
												...d,
												brand: {
													...d.brand,
													groups: PRESET_GROUPS.filter((g) =>
														g === group ? e.target.checked : d.brand.groups.includes(g),
													),
												},
											}))
										}
									/>
									{ts(GROUP_LABEL_KEYS[group])}
								</label>
							))}
						</div>
					</Section>

					<Section title={ts("brandPresets.groupVisual")}>
						<WallpaperPicker
							value={appearance.wallpaper}
							hasDocument
							onChange={(wallpaper) => look({ wallpaper })}
							onPickFile={pick}
							updateNativeBackground={false}
						/>
						{input}
						<Select<AspectRatio>
							label={ts("effects.format")}
							value={appearance.aspectRatio}
							options={[
								{ value: "auto", label: ts("effects.formatAuto") },
								{ value: "native", label: ts("effects.formatOriginal") },
								...ASPECT_RATIO_PRESETS.map((r) => ({ value: r as AspectRatio, label: r })),
							]}
							onChange={(aspectRatio) => look({ aspectRatio })}
						/>
						<Select
							label={ts("effects.frame")}
							value={appearance.frame}
							options={RECORDING_FRAMES.map((f) => ({ value: f, label: ts(FRAME_LABEL_KEYS[f]) }))}
							onChange={(frame) => look({ frame })}
						/>
						<div className={styles.sliderGrid}>
							{slider(
								ts("effects.padding"),
								appearance.padding,
								"padding",
								(padding) => look({ padding }),
								1,
								"%",
							)}
							{slider(
								ts("effects.roundness"),
								appearance.borderRadius,
								"borderRadius",
								(borderRadius) => look({ borderRadius }),
								1,
								"px",
							)}
							{slider(
								ts("effects.shadow"),
								appearance.shadowIntensity,
								"shadowIntensity",
								(shadowIntensity) => look({ shadowIntensity }),
								1,
								"%",
								100,
							)}
							{slider(
								ts("effects.blurBg"),
								appearance.backgroundBlur,
								"backgroundBlur",
								(backgroundBlur) => look({ backgroundBlur }),
								1,
								"%",
								100,
							)}
							{slider(
								ts("effects.motionBlur"),
								appearance.motionBlurAmount,
								"motionBlurAmount",
								(motionBlurAmount) => look({ motionBlurAmount }),
								1,
								"%",
								100,
							)}
						</div>
					</Section>

					<Section title={ts("brandPresets.groupCursorZoom")}>
						<Switch
							label={ts("cursor.show")}
							checked={appearance.cursorShow}
							onChange={(cursorShow) => look({ cursorShow })}
						/>
						<Switch
							label={ts("cursor.autoHide")}
							checked={appearance.cursorAutoHide}
							onChange={(cursorAutoHide) => look({ cursorAutoHide })}
						/>
						<Switch
							label={ts("cursor.clickImpact")}
							checked={appearance.cursor.clickImpact}
							onChange={(clickImpact) => cursor({ clickImpact })}
						/>
						<Switch
							label={ts("cursor.clickSound")}
							checked={appearance.cursor.clickSound}
							onChange={(clickSound) => cursor({ clickSound })}
						/>
						<div className={styles.sliderGrid}>
							{slider(
								ts("cursor.size"),
								appearance.cursor.size,
								"cursorSize",
								(size) => cursor({ size }),
								0.1,
							)}
							{slider(
								ts("cursor.smoothing"),
								appearance.cursor.smoothing,
								"cursorSmoothing",
								(smoothing) => cursor({ smoothing }),
								1,
								"%",
								100,
							)}
							{slider(
								ts("cursor.clickBounce"),
								appearance.cursor.clickBounce,
								"cursorClickBounce",
								(clickBounce) => cursor({ clickBounce }),
								0.1,
							)}
						</div>
						<Switch
							label={ts("brandPresets.autoZoom")}
							checked={brand.zoom.autoZoom}
							onChange={(autoZoom) => extra("zoom", { autoZoom })}
						/>
						<Select<number>
							label={ts("zoom.level")}
							value={brand.zoom.scale ?? 0}
							options={[
								{ value: 0, label: ts("effects.formatAuto") },
								...ZOOM_LEVELS.map((level) => ({ value: level, label: `${level}×` })),
							]}
							onChange={(level) => extra("zoom", { scale: level || null })}
						/>
						<Switch
							label={ts("brandPresets.followCursor")}
							checked={brand.zoom.followCursor}
							onChange={(followCursor) => extra("zoom", { followCursor })}
						/>
					</Section>

					<Section title={ts("brandPresets.groupWebcam")}>
						<Switch
							label={ts("brandPresets.showWebcam")}
							checked={appearance.webcamLayoutPreset !== "no-webcam"}
							onChange={(shown) =>
								look({ webcamLayoutPreset: shown ? "picture-in-picture" : "no-webcam" })
							}
						/>
						{appearance.webcamLayoutPreset !== "no-webcam" ? (
							<>
								<Select<WebcamAnchor>
									label={ts("layout.webcamPosition")}
									value={brand.webcam.anchor}
									options={WEBCAM_ANCHORS.map((a) => ({ value: a, label: ts(anchorLabelKey(a)) }))}
									onChange={(anchor) => extra("webcam", { anchor })}
								/>
								<Select
									label={ts("layout.webcamBackground")}
									value={appearance.webcamBackgroundMode}
									options={(["none", "blur", "transparent", "custom"] as const).map((m) => ({
										value: m,
										label: ts(`layout.bgModes.${m}`),
									}))}
									onChange={(webcamBackgroundMode) => look({ webcamBackgroundMode })}
								/>
								<Switch
									label={ts("layout.mirrorWebcam")}
									checked={appearance.webcamMirrored}
									onChange={(webcamMirrored) => look({ webcamMirrored })}
								/>
								<div className={styles.sliderGrid}>
									{slider(
										ts("layout.webcamSize"),
										appearance.webcamSizePreset,
										"webcamSizePreset",
										(webcamSizePreset) => look({ webcamSizePreset }),
									)}
									{slider(
										ts("effects.roundness"),
										appearance.webcamRoundness,
										"webcamRoundness",
										(webcamRoundness) => look({ webcamRoundness }),
										1,
										"%",
										100,
									)}
									{slider(
										ts("effects.shadow"),
										brand.webcam.shadow,
										"webcamShadowIntensity",
										(shadow) => extra("webcam", { shadow }),
										1,
										"%",
										100,
									)}
								</div>
							</>
						) : null}
					</Section>

					<Section title={ts("brandPresets.groupExport")}>
						<Select
							label={ts("brandPresets.format")}
							value={brand.export.format}
							options={EXPORT_FORMATS.map((f) => ({ value: f, label: f.toUpperCase() }))}
							onChange={(format) => extra("export", { format })}
						/>
						<Select
							label={ts("exportQuality.title")}
							value={brand.export.quality}
							options={EXPORT_QUALITIES.map((q) => ({
								value: q,
								label: ts(
									`exportQuality.${{ medium: "low", good: "medium", qhd: "qhd", source: "high" }[q]}`,
								),
							}))}
							onChange={(quality) => extra("export", { quality })}
						/>
						<Select
							label={te("exportDialog.frameRate")}
							value={brand.export.fps}
							options={MP4_FRAME_RATES.map((r) => ({ value: r, label: `${r} FPS` }))}
							onChange={(fps) => extra("export", { fps })}
						/>
						<Select
							label={ts("gifSettings.frameRate")}
							value={brand.export.gifFrameRate}
							options={GIF_FRAME_RATES.map((r) => ({ value: r, label: `${r} FPS` }))}
							onChange={(gifFrameRate) => extra("export", { gifFrameRate })}
						/>
					</Section>

					<Section title={ts("brandPresets.groupCapture")}>
						<Switch
							label={ts("brandPresets.edgeCorrection")}
							checked={brand.capture.edgeCorrection}
							onChange={(edgeCorrection) => extra("capture", { edgeCorrection })}
						/>
						<Switch
							label={ts("brandPresets.cropEnabled")}
							checked={brand.capture.cropEnabled}
							onChange={(cropEnabled) => extra("capture", { cropEnabled })}
						/>
						<div className={own.insets}>
							{(["top", "bottom", "left", "right"] as const).map((side) => (
								<label key={side}>
									{ts(`brandPresets.inset.${side}`)}
									<input
										type="number"
										className={styles.control}
										min={0}
										max={CROP_INSET_MAX}
										value={brand.capture.insets[side]}
										disabled={!brand.capture.cropEnabled}
										onChange={(e) =>
											extra("capture", {
												insets: {
													...brand.capture.insets,
													[side]: Math.min(
														CROP_INSET_MAX,
														Math.max(0, Math.round(Number(e.target.value) || 0)),
													),
												},
											})
										}
									/>
								</label>
							))}
						</div>
					</Section>
				</div>
			</ModalShell>
		</TooltipProvider>
	);
}
