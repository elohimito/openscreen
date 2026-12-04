// Black capture edges, in the composition pane: detect, adjust by the pixel, preview, reset.

import { useState } from "react";
import { useScopedT } from "@/contexts/I18nContext";
import { getEditorSettings, patchEditorSettings } from "@/lib/ai-edition/store/editorSettings";
import { useProjectStore } from "@/lib/ai-edition/store/projectStore";
import {
	type CropInsets,
	captureFromLegacyEditor,
	DEFAULT_BRAND_SETTINGS,
	NO_INSETS,
} from "@/lib/fork/brand/settings";
import { detectEdges } from "@/lib/fork/edges";
import { cropAssetClips, cropToInsets, hideCorners } from "@/lib/fork/edges/crop";
import { sampleFrames } from "@/lib/fork/edges/sample";
import { isNativeCompositorActive, pushAllNativeParams } from "@/native";
import styles from "../ai-edition/NewEditorShell.module.css";
import { Toggle } from "../ai-edition/RightPanes";
import { toFileUrl } from "../video-editor/projectPersistence";
import own from "./EdgeSection.module.css";

const SIDES = ["top", "bottom", "left", "right"] as const;
type Side = (typeof SIDES)[number];
/** Source pixels shown in each magnified patch. */
const PATCH = 24;

/** The middle of each side, magnified, with the trimmed band marked. */
function edgePatches(canvas: HTMLCanvasElement, insets: CropInsets): Record<Side, string> {
	return Object.fromEntries(
		SIDES.map((side) => {
			const patch = document.createElement("canvas");
			patch.width = PATCH * 4;
			patch.height = PATCH * 4;
			const context = patch.getContext("2d");
			if (!context) return [side, ""];
			context.imageSmoothingEnabled = false;
			const x =
				side === "left" ? 0 : side === "right" ? canvas.width - PATCH : (canvas.width - PATCH) / 2;
			const y =
				side === "top"
					? 0
					: side === "bottom"
						? canvas.height - PATCH
						: (canvas.height - PATCH) / 2;
			context.drawImage(canvas, x, y, PATCH, PATCH, 0, 0, patch.width, patch.height);
			const band = Math.min(PATCH, insets[side]) * 4;
			context.fillStyle = "rgb(239 68 68 / 0.55)";
			if (side === "top") context.fillRect(0, 0, patch.width, band);
			if (side === "bottom") context.fillRect(0, patch.height - band, patch.width, band);
			if (side === "left") context.fillRect(0, 0, band, patch.height);
			if (side === "right") context.fillRect(patch.width - band, 0, band, patch.height);
			return [side, patch.toDataURL()];
		}),
	) as Record<Side, string>;
}

export function EdgeSection() {
	const ts = useScopedT("settings");
	const tc = useScopedT("common");
	const document_ = useProjectStore((s) => s.document);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState<string | null>(null);
	const [patches, setPatches] = useState<Record<Side, string> | null>(null);

	const clip = document_?.timeline.clips[0];
	const asset = document_?.assets.find((a) => a.id === clip?.assetId);
	const source = asset?.video as { width?: number; height?: number } | undefined;
	const size =
		source?.width && source.height ? { width: source.width, height: source.height } : null;
	const insets = size ? cropToInsets(clip?.cropRegion, size) : NO_INSETS;
	const capture =
		captureFromLegacyEditor(document_?.legacyEditor) ?? DEFAULT_BRAND_SETTINGS.capture;
	const ready = Boolean(document_ && asset && size);

	/** One write, one undo step; the choice is also what "save as preset" records. */
	const write = async (
		next: CropInsets,
		cornerRadius = 0,
		edgeCorrection = capture.edgeCorrection,
	) => {
		const live = useProjectStore.getState().document;
		if (!live || !asset || !size) return;
		let edited = cropAssetClips(live, asset.id, next, size);
		if (cornerRadius > 0) edited = hideCorners(edited, cornerRadius, size);
		edited = patchEditorSettings(edited, {
			brandCapture: {
				cropEnabled: Object.values(next).some((v) => v > 0),
				insets: next,
				edgeCorrection,
			},
		});
		await useProjectStore.getState().saveDocument(edited, { history: true });
		if (isNativeCompositorActive()) pushAllNativeParams(getEditorSettings(edited));
	};

	const preview = async (shown: CropInsets) => {
		if (!asset) return;
		const [images] = await sampleFrames(
			toFileUrl(asset.originalPath),
			(_, canvas) => edgePatches(canvas, shown),
			1,
		);
		setPatches(images);
	};

	const run = async (work: () => Promise<void>) => {
		setBusy(true);
		setMessage(null);
		try {
			await work();
		} catch {
			setMessage(ts("edges.failed"));
		} finally {
			setBusy(false);
		}
	};

	const detect = () =>
		run(async () => {
			if (!asset) return;
			const { report } = await detectEdges(asset.originalPath);
			const found = Object.values(report.insets).some((v) => v > 0);
			const framed = document_ ? getEditorSettings(document_) : null;
			const canRound = Boolean(framed && (framed.padding > 0 || framed.frame !== "none"));
			if (found || (report.cornerRadius > 0 && canRound)) {
				const next = Object.fromEntries(
					SIDES.map((side) => [side, Math.max(insets[side], report.insets[side])]),
				) as unknown as CropInsets;
				await write(next, report.cornerRadius);
				await preview(next);
			}
			if (report.cornerRadius > 0) {
				setMessage(ts(canRound ? "edges.cornersHidden" : "edges.cornersNeedPadding"));
			} else {
				setMessage(ts(found ? "edges.trimmed" : "edges.none"));
			}
		});

	return (
		<>
			<div className={styles.sectionLabel}>{ts("edges.title")}</div>
			<p className={`${styles.hint} ${own.inset}`}>{ts("edges.help")}</p>
			<div className={own.actions}>
				<button
					type="button"
					className={styles.rowAction}
					disabled={!ready || busy}
					onClick={() => void detect()}
				>
					{ts(busy ? "edges.working" : "edges.detect")}
				</button>
				<button
					type="button"
					className={styles.rowAction}
					disabled={!ready || busy}
					onClick={() => void run(() => preview(insets))}
				>
					{ts("edges.preview")}
				</button>
				<button
					type="button"
					className={styles.rowAction}
					disabled={!ready || busy || Object.values(insets).every((v) => v === 0)}
					onClick={() =>
						void run(async () => {
							await write(NO_INSETS);
							setPatches(null);
						})
					}
				>
					{tc("actions.resetToDefault")}
				</button>
			</div>
			<div className={own.insets}>
				{SIDES.map((side) => (
					<label key={side}>
						{ts(`brandPresets.inset.${side}`)}
						{/* Uncontrolled and keyed by the value: typed freely, written on leaving. */}
						<input
							key={insets[side]}
							type="number"
							className={styles.control}
							min={0}
							max={
								size
									? Math.floor((side === "left" || side === "right" ? size.width : size.height) / 4)
									: 0
							}
							defaultValue={insets[side]}
							disabled={!ready || busy}
							onBlur={(e) => {
								const value = Math.max(0, Math.round(Number(e.target.value) || 0));
								if (value === insets[side]) return;
								const next = { ...insets, [side]: value };
								void run(async () => {
									await write(next);
									if (patches) await preview(next);
								});
							}}
							onKeyDown={(e) => {
								if (e.key === "Enter") e.currentTarget.blur();
							}}
						/>
					</label>
				))}
			</div>
			{patches ? (
				<div className={own.patches}>
					{SIDES.map((side) => (
						<figure key={side}>
							<img src={patches[side]} alt="" />
							<figcaption>{ts(`brandPresets.inset.${side}`)}</figcaption>
						</figure>
					))}
				</div>
			) : null}
			<div className={styles.paneRow}>
				<span className={styles.label}>{ts("brandPresets.edgeCorrection")}</span>
				<Toggle
					ariaLabel={ts("brandPresets.edgeCorrection")}
					checked={capture.edgeCorrection}
					disabled={!ready || busy}
					onChange={(on) => void run(() => write(insets, 0, on))}
				/>
			</div>
			{message ? (
				<p className={`${styles.hint} ${own.inset}`} role="status">
					{message}
				</p>
			) : null}
		</>
	);
}
