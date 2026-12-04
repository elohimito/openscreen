// The custom gradient editor and the saved gradient list (fork feature). It sits in the
// Gradient tab of the background picker and writes plain CSS into `settings.wallpaper`.

import {
	Copy,
	CopyPlus,
	Pencil,
	Plus,
	SlidersHorizontal,
	TextCursorInput,
	Trash2,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { toast } from "sonner";
import { Tooltip, TooltipProvider } from "@/components/ui/tooltip";
import { useScopedT } from "@/contexts/I18nContext";
import {
	deleteGradient,
	duplicateGradient,
	GRADIENT_NAME_MAX,
	loadGradients,
	type SavedGradient,
	saveGradient,
	storeGradients,
	updateGradient,
} from "@/lib/fork/gradient/library";
import {
	addStop,
	DEFAULT_GRADIENT,
	type GradientSpec,
	gradientToCss,
	MAX_STOPS,
	MIN_STOPS,
	parseGradient,
	removeStop,
	toHexColor,
} from "@/lib/fork/gradient/model";
import { ColorField } from "../ai-edition/ColorField";
import styles from "../ai-edition/NewEditorShell.module.css";
import { ChoiceRow, SliderCell } from "../ai-edition/RightPanes";
import own from "./GradientEditor.module.css";

interface GradientEditorProps {
	/** The wallpaper in use, whatever its kind. */
	value: string;
	disabled: boolean;
	onChange: (css: string) => void;
	onLiveChange: (css: string) => void;
	onCommit: () => void;
}

function IconButton({
	label,
	disabled,
	onClick,
	children,
}: {
	label: string;
	disabled?: boolean;
	onClick: () => void;
	children: ReactNode;
}) {
	return (
		<Tooltip content={label}>
			<button
				type="button"
				className={own.iconButton}
				aria-label={label}
				disabled={disabled}
				onClick={onClick}
			>
				{children}
			</button>
		</Tooltip>
	);
}

/** A hex field that only reports a complete colour, and keeps what is being typed meanwhile. */
function HexInput({
	label,
	value,
	disabled,
	onChange,
	onCommit,
}: {
	label: string;
	value: string;
	disabled: boolean;
	onChange: (hex: string) => void;
	onCommit: () => void;
}) {
	const [draft, setDraft] = useState(value);
	useEffect(() => setDraft(value), [value]);
	return (
		<input
			type="text"
			className={`${styles.control} ${own.hex}`}
			aria-label={label}
			aria-invalid={toHexColor(draft) === null}
			value={draft}
			maxLength={7}
			spellCheck={false}
			disabled={disabled}
			onChange={(e) => {
				const next = e.target.value;
				setDraft(next);
				if (/^#?[0-9a-f]{6}$/i.test(next.trim())) onChange(toHexColor(next) as string);
			}}
			onBlur={() => {
				// Short form (#abc) is taken once the field is left, not halfway through typing.
				const hex = toHexColor(draft);
				if (hex && hex !== value) onChange(hex);
				else setDraft(value);
				onCommit();
			}}
			onKeyDown={(e) => {
				if (e.key === "Enter") e.currentTarget.blur();
			}}
		/>
	);
}

export function GradientEditor({
	value,
	disabled,
	onChange,
	onLiveChange,
	onCommit,
}: GradientEditorProps) {
	const ts = useScopedT("settings");
	const tc = useScopedT("common");
	const [open, setOpen] = useState(false);
	const [draft, setDraft] = useState<GradientSpec>(() => parseGradient(value) ?? DEFAULT_GRADIENT);
	// Follow a gradient chosen elsewhere (a swatch, a preset, undo). Our own writes come back
	// as the same CSS and are left alone, so stops do not reorder under the pointer.
	const [seen, setSeen] = useState(value);
	if (value !== seen) {
		setSeen(value);
		const parsed = value === gradientToCss(draft) ? null : parseGradient(value);
		if (parsed) setDraft(parsed);
	}

	const [saved, setSaved] = useState<SavedGradient[]>(() => loadGradients());
	const [name, setName] = useState("");
	const [editingId, setEditingId] = useState<string | null>(null);
	const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
	const [deletingId, setDeletingId] = useState<string | null>(null);
	const [cssDraft, setCssDraft] = useState("");
	const [cssInvalid, setCssInvalid] = useState(false);

	const editing = saved.find((entry) => entry.id === editingId) ?? null;
	const css = gradientToCss(draft);

	const preview = (next: GradientSpec) => {
		setDraft(next);
		onLiveChange(gradientToCss(next));
	};
	const apply = (next: GradientSpec) => {
		setDraft(next);
		onChange(gradientToCss(next));
	};
	const setStop = (index: number, patch: Partial<GradientSpec["stops"][number]>) =>
		preview({
			...draft,
			stops: draft.stops.map((stop, i) => (i === index ? { ...stop, ...patch } : stop)),
		});

	const keep = (next: SavedGradient[]) => {
		try {
			storeGradients(next);
			setSaved(next);
			return true;
		} catch {
			toast.error(ts("gradientEditor.storageFailed"));
			return false;
		}
	};

	const importCss = () => {
		const parsed = parseGradient(cssDraft);
		setCssInvalid(!parsed);
		if (!parsed) return;
		setCssDraft("");
		apply(parsed);
	};

	const copyCss = async () => {
		try {
			await navigator.clipboard.writeText(css);
			toast.success(ts("gradientEditor.cssCopied"));
		} catch {
			// The field below still shows the text, to be copied by hand.
			setCssDraft(css);
		}
	};

	return (
		<TooltipProvider>
			<div className={own.root}>
				<button
					type="button"
					className={styles.rowAction}
					aria-expanded={open}
					disabled={disabled}
					onClick={() => setOpen(!open)}
				>
					<SlidersHorizontal size={13} aria-hidden="true" />
					{ts("gradientEditor.title")}
				</button>
			</div>

			{open ? (
				<div className={own.editor}>
					<div
						className={own.preview}
						role="img"
						aria-label={ts("gradientEditor.preview")}
						style={{ background: css }}
					/>
					<div className={own.inset}>
						<ChoiceRow<GradientSpec["type"]>
							label={ts("gradientEditor.type")}
							options={[
								{ value: "linear", label: ts("gradientEditor.linear") },
								{ value: "radial", label: ts("gradientEditor.radial") },
							]}
							value={draft.type}
							disabled={disabled}
							onChange={(type) => apply({ ...draft, type })}
						/>
					</div>
					<div className={styles.sliderGrid}>
						{draft.type === "linear" ? (
							<SliderCell
								full
								label={ts("gradientEditor.angle")}
								value={draft.angle}
								min={0}
								max={359}
								suffix="°"
								disabled={disabled}
								onChange={(angle) => preview({ ...draft, angle })}
								onCommit={onCommit}
							/>
						) : (
							(["x", "y"] as const).map((axis) => (
								<SliderCell
									key={axis}
									label={ts(axis === "x" ? "gradientEditor.centerX" : "gradientEditor.centerY")}
									value={draft.center[axis]}
									min={0}
									max={100}
									suffix="%"
									disabled={disabled}
									onChange={(v) => preview({ ...draft, center: { ...draft.center, [axis]: v } })}
									onCommit={onCommit}
								/>
							))
						)}
					</div>

					<div className={styles.sectionLabel}>{ts("gradientEditor.stops")}</div>
					<ul className={own.stops}>
						{/* Keyed by place: stops have no identity of their own. */}
						{draft.stops.map((stop, index) => (
							<li key={index} className={own.stop}>
								<ColorField
									label={ts("gradientEditor.stopColor", { index: index + 1 })}
									value={stop.color}
									disabled={disabled}
									onChange={(color) => {
										if (/^#[0-9a-f]{6}$/i.test(color))
											setStop(index, { color: color.toLowerCase() });
									}}
									onCommit={onCommit}
								/>
								<HexInput
									label={ts("gradientEditor.stopHex", { index: index + 1 })}
									value={stop.color}
									disabled={disabled}
									onChange={(color) => setStop(index, { color })}
									onCommit={onCommit}
								/>
								<input
									type="number"
									className={`${styles.control} ${own.position}`}
									aria-label={ts("gradientEditor.stopPosition", { index: index + 1 })}
									min={0}
									max={100}
									value={Math.round(stop.position)}
									disabled={disabled}
									onChange={(e) =>
										setStop(index, {
											position: Math.min(100, Math.max(0, Number(e.target.value) || 0)),
										})
									}
									onBlur={onCommit}
								/>
								<span className={own.unit}>%</span>
								<IconButton
									label={ts("gradientEditor.removeStop", { index: index + 1 })}
									disabled={disabled || draft.stops.length <= MIN_STOPS}
									onClick={() => apply(removeStop(draft, index))}
								>
									<Trash2 size={13} />
								</IconButton>
							</li>
						))}
					</ul>
					<div className={own.inset}>
						<button
							type="button"
							className={styles.rowAction}
							disabled={disabled || draft.stops.length >= MAX_STOPS}
							onClick={() => apply(addStop(draft))}
						>
							<Plus size={13} aria-hidden="true" />
							{ts("gradientEditor.addStop")}
						</button>
					</div>

					<div className={styles.sectionLabel}>CSS</div>
					<div className={own.line}>
						<input
							type="text"
							className={`${styles.control} ${own.grow}`}
							aria-label={ts("gradientEditor.cssPlaceholder")}
							aria-invalid={cssInvalid}
							placeholder={ts("gradientEditor.cssPlaceholder")}
							value={cssDraft}
							spellCheck={false}
							disabled={disabled}
							onChange={(e) => {
								setCssDraft(e.target.value);
								setCssInvalid(false);
							}}
							onKeyDown={(e) => {
								if (e.key === "Enter") importCss();
							}}
						/>
						<button
							type="button"
							className={styles.rowAction}
							disabled={disabled || !cssDraft.trim()}
							onClick={importCss}
						>
							{ts("gradientEditor.cssApply")}
						</button>
						<IconButton label={ts("gradientEditor.cssCopy")} onClick={() => void copyCss()}>
							<Copy size={13} />
						</IconButton>
					</div>
					{cssInvalid ? (
						<p className={own.error} role="alert">
							{ts("gradientEditor.cssInvalid")}
						</p>
					) : null}

					<div className={own.line}>
						<input
							type="text"
							className={`${styles.control} ${own.grow}`}
							aria-label={ts("gradientEditor.namePlaceholder")}
							placeholder={ts("gradientEditor.namePlaceholder")}
							value={name}
							maxLength={GRADIENT_NAME_MAX}
							onChange={(e) => setName(e.target.value)}
						/>
						<button
							type="button"
							className={styles.rowAction}
							onClick={() => {
								if (keep(saveGradient(saved, name, draft))) {
									setName("");
									setEditingId(null);
								}
							}}
						>
							{tc("actions.save")}
						</button>
					</div>
					{editing ? (
						<div className={own.inset}>
							<button
								type="button"
								className={styles.rowAction}
								onClick={() => {
									if (keep(updateGradient(saved, editing.id, { spec: draft }))) setEditingId(null);
								}}
							>
								{ts("gradientEditor.update", { name: editing.name })}
							</button>
						</div>
					) : null}
				</div>
			) : null}

			<div className={styles.sectionLabel}>{ts("gradientEditor.saved")}</div>
			{saved.length === 0 ? (
				<p className={`${styles.hint} ${own.inset}`}>{ts("gradientEditor.empty")}</p>
			) : (
				<ul className={own.saved}>
					{saved.map((entry) => (
						<li key={entry.id} className={own.savedRow}>
							{renaming?.id === entry.id ? (
								<form
									className={own.renameForm}
									onSubmit={(e) => {
										e.preventDefault();
										if (keep(updateGradient(saved, entry.id, { name: renaming.name }))) {
											setRenaming(null);
										}
									}}
								>
									<input
										type="text"
										className={`${styles.control} ${own.grow}`}
										aria-label={ts("gradientEditor.namePlaceholder")}
										value={renaming.name}
										maxLength={GRADIENT_NAME_MAX}
										autoFocus
										onChange={(e) => setRenaming({ id: entry.id, name: e.target.value })}
										onKeyDown={(e) => {
											if (e.key === "Escape") setRenaming(null);
										}}
									/>
									<button type="submit" className={styles.rowAction}>
										{tc("actions.save")}
									</button>
								</form>
							) : (
								<>
									<button
										type="button"
										className={`${own.apply} ${value === entry.css ? own.active : ""}`}
										aria-label={ts("gradientEditor.apply", { name: entry.name })}
										aria-pressed={value === entry.css}
										disabled={disabled}
										onClick={() => onChange(entry.css)}
									>
										<span className={own.swatch} style={{ background: entry.css }} />
										<span className={own.name}>{entry.name}</span>
									</button>
									{deletingId === entry.id ? (
										<>
											<button
												type="button"
												className={`${styles.rowAction} ${own.danger}`}
												onClick={() => {
													if (keep(deleteGradient(saved, entry.id))) setDeletingId(null);
												}}
											>
												{tc("actions.delete")}
											</button>
											<button
												type="button"
												className={styles.rowAction}
												onClick={() => setDeletingId(null)}
											>
												{tc("actions.cancel")}
											</button>
										</>
									) : (
										<>
											<IconButton
												label={`${tc("actions.edit")}: ${entry.name}`}
												disabled={disabled}
												onClick={() => {
													const spec = parseGradient(entry.css);
													if (!spec) return;
													setOpen(true);
													setEditingId(entry.id);
													apply(spec);
												}}
											>
												<Pencil size={13} />
											</IconButton>
											<IconButton
												label={`${ts("gradientEditor.rename")}: ${entry.name}`}
												onClick={() => setRenaming({ id: entry.id, name: entry.name })}
											>
												<TextCursorInput size={13} />
											</IconButton>
											<IconButton
												label={`${ts("gradientEditor.duplicate")}: ${entry.name}`}
												onClick={() =>
													keep(duplicateGradient(saved, entry.id, ts("gradientEditor.copySuffix")))
												}
											>
												<CopyPlus size={13} />
											</IconButton>
											<IconButton
												label={`${tc("actions.delete")}: ${entry.name}`}
												onClick={() => setDeletingId(entry.id)}
											>
												<Trash2 size={13} />
											</IconButton>
										</>
									)}
								</>
							)}
						</li>
					))}
				</ul>
			)}
		</TooltipProvider>
	);
}
