// Custom gradients (fork feature). A gradient is stored where every wallpaper already is,
// as CSS text in `settings.wallpaper`, so projects and presets need no new field and an
// upstream build still opens them. This module is the typed view of that text.

import { parseCssGradient } from "@/lib/exporter/gradientParser";

export interface GradientStop {
	/** "#rrggbb", lower case. */
	color: string;
	/** 0..100, percent along the gradient. */
	position: number;
}

export interface GradientSpec {
	type: "linear" | "radial";
	/** CSS degrees. Kept for a radial gradient too, so switching types loses nothing. */
	angle: number;
	/** Radial centre, 0..100 percent of the frame. */
	center: { x: number; y: number };
	stops: GradientStop[];
}

export const MIN_STOPS = 2;
export const MAX_STOPS = 12;
/** What the compositor's native linear gradient draws exactly; beyond it, it drops stops. */
export const NATIVE_MAX_STOPS = 4;

export const DEFAULT_GRADIENT: GradientSpec = {
	type: "linear",
	angle: 135,
	center: { x: 50, y: 50 },
	stops: [
		{ color: "#e8ece2", position: 0 },
		{ color: "#a5b395", position: 100 },
	],
};

const clampPercent = (value: number) =>
	Number.isFinite(value) ? Math.round(Math.min(100, Math.max(0, value)) * 10) / 10 : 0;

export function normalizeAngle(value: number): number {
	if (!Number.isFinite(value)) return DEFAULT_GRADIENT.angle;
	return ((Math.round(value) % 360) + 360) % 360;
}

/** "#abc", "#aabbcc", "abc" or "rgb(r, g, b)" as "#rrggbb"; null for anything else. */
export function toHexColor(input: string): string | null {
	const value = input.trim().toLowerCase();
	const hex = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value)?.[1];
	if (hex) {
		return `#${hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex}`;
	}
	const rgb =
		/^rgba?\(\s*(\d+)\s*[, ]\s*(\d+)\s*[, ]\s*(\d+)\s*(?:[,/]\s*(?:1(?:\.0+)?|100%)\s*)?\)$/.exec(
			value,
		);
	if (!rgb) return null;
	const channels = rgb.slice(1, 4).map(Number);
	if (channels.some((c) => c > 255)) return null;
	return `#${channels.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
}

/** Throws on fewer than two stops or a colour that is not opaque; orders and bounds the rest. */
export function normalizeGradient(spec: GradientSpec): GradientSpec {
	if (spec.stops.length < MIN_STOPS) {
		throw new TypeError(`A gradient needs at least ${MIN_STOPS} colour stops.`);
	}
	if (spec.stops.length > MAX_STOPS) {
		throw new TypeError(`A gradient takes at most ${MAX_STOPS} colour stops.`);
	}
	const stops = spec.stops.map((stop) => {
		const color = toHexColor(stop.color);
		if (!color) throw new TypeError(`Not a usable gradient colour: ${stop.color}`);
		return { color, position: clampPercent(stop.position) };
	});
	// Stable, so two stops at one position (a hard edge) keep their order.
	stops.sort((a, b) => a.position - b.position);
	return {
		type: spec.type === "radial" ? "radial" : "linear",
		angle: normalizeAngle(spec.angle),
		center: { x: clampPercent(spec.center.x), y: clampPercent(spec.center.y) },
		stops,
	};
}

export function gradientToCss(spec: GradientSpec): string {
	const { type, angle, center, stops } = normalizeGradient(spec);
	const list = stops.map((s) => `${s.color} ${s.position}%`).join(", ");
	return type === "radial"
		? `radial-gradient(circle at ${center.x}% ${center.y}%, ${list})`
		: `linear-gradient(${angle}deg, ${list})`;
}

const DIRECTION_ANGLES: Record<string, number> = {
	"to top": 0,
	"to top right": 45,
	"to right": 90,
	"to bottom right": 135,
	"to bottom": 180,
	"to bottom left": 225,
	"to left": 270,
	"to top left": 315,
};

/**
 * Reads CSS back into a spec, or null when it cannot be represented faithfully enough to
 * edit: not a linear or radial gradient, a translucent or named colour, a repeating one.
 * A radial gradient is read as a circle reaching the farthest corner, the shape drawn here.
 * Also accepts what people paste from a stylesheet: a `background:` prefix and a semicolon.
 */
export function parseGradient(input: string): GradientSpec | null {
	const css = input
		.trim()
		.replace(/^background(?:-image)?\s*:\s*/i, "")
		.replace(/;\s*$/, "")
		.trim();
	if (css.length > 2000 || /url\(/i.test(css)) return null;
	const parsed = parseCssGradient(css);
	if (!parsed) return null;
	const descriptor = parsed.descriptor?.trim().toLowerCase().replace(/\s+/g, " ") ?? "";
	const degrees = /(-?\d*\.?\d+)deg/.exec(descriptor)?.[1];
	const at = /at\s+(-?\d*\.?\d+)%\s+(-?\d*\.?\d+)%/.exec(descriptor);
	if (parsed.type === "linear" && descriptor && !degrees && !(descriptor in DIRECTION_ANGLES)) {
		return null;
	}
	// The parser skips arguments it cannot read. Dropping a stop silently would change the picture.
	const argumentCount = splitTopLevel(css.slice(css.indexOf("(") + 1, -1)).length;
	if (argumentCount !== parsed.stops.length + (parsed.descriptor ? 1 : 0)) return null;
	try {
		return normalizeGradient({
			type: parsed.type,
			angle:
				parsed.type === "radial"
					? DEFAULT_GRADIENT.angle
					: degrees
						? Number.parseFloat(degrees)
						: (DIRECTION_ANGLES[descriptor] ?? 180),
			center: at ? { x: Number(at[1]), y: Number(at[2]) } : { x: 50, y: 50 },
			stops: parsed.stops.map((s) => ({ color: s.color, position: s.offset * 100 })),
		});
	} catch {
		return null;
	}
}

function splitTopLevel(input: string): string[] {
	const parts: string[] = [];
	let depth = 0;
	let current = "";
	for (const char of input) {
		if (char === "(") depth += 1;
		if (char === ")") depth -= 1;
		if (char === "," && depth === 0) {
			parts.push(current);
			current = "";
		} else {
			current += char;
		}
	}
	parts.push(current);
	return parts.filter((part) => part.trim());
}

/** A new stop in the widest gap, coloured as the gradient already is there. */
export function addStop(spec: GradientSpec): GradientSpec {
	if (spec.stops.length >= MAX_STOPS) return spec;
	const stops = normalizeGradient(spec).stops;
	let widest = 0;
	for (let i = 1; i < stops.length - 1; i += 1) {
		if (
			stops[i + 1].position - stops[i].position >
			stops[widest + 1].position - stops[widest].position
		) {
			widest = i;
		}
	}
	const a = stops[widest];
	const b = stops[widest + 1];
	const mix = [1, 3, 5].map((at) =>
		Math.round(
			(Number.parseInt(a.color.slice(at, at + 2), 16) +
				Number.parseInt(b.color.slice(at, at + 2), 16)) /
				2,
		)
			.toString(16)
			.padStart(2, "0"),
	);
	return normalizeGradient({
		...spec,
		stops: [...stops, { color: `#${mix.join("")}`, position: (a.position + b.position) / 2 }],
	});
}

export function removeStop(spec: GradientSpec, index: number): GradientSpec {
	if (spec.stops.length <= MIN_STOPS) return spec;
	return { ...spec, stops: spec.stops.filter((_, i) => i !== index) };
}
