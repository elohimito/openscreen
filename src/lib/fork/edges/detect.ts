// Finds the black edges a window capture can leave: a line or two along a side, and the dark
// wedges where a rounded window corner was transparent. Conservative on purpose: dark
// interfaces are real content, so an edge is only trimmed when it is thin, pure black, the
// same depth in every sampled frame, and followed at once by something that is not black.

import { type CropInsets, NO_INSETS } from "../brand/settings";

export interface Frame {
	width: number;
	height: number;
	/** RGBA, row by row. */
	data: Uint8ClampedArray | Uint8Array;
}

/** The brightest channel a pixel may have and still count as capture black. */
const BLACK_MAX = 12;
/** 4:2:0 video smears the neighbour's color into a black line: still black to the eye (luma
 * within BLACK_MAX), with one channel lifted no higher than this. */
const BLEED_MAX = 40;
/** What the first line inside the edge must average for the step to count as an edge. */
const CONTENT_MIN = 24;
/** Thicker than this is a letterbox or a dark interface, not a capture artifact. */
export const MAX_EDGE_PX = 4;
const MAX_CORNER_DIAGONAL_PX = 24;
const LINE_BLACK_FRACTION = 0.995;
/** A frame this dark (a loading screen, a fade) says nothing about edges. */
const DARK_FRAME_MEAN = 10;
const MIN_USABLE_FRAMES = 3;
export const CORNERS = ["topLeft", "topRight", "bottomLeft", "bottomRight"] as const;

const SIDES = ["top", "bottom", "left", "right"] as const;
type Side = (typeof SIDES)[number];

export interface FrameEdges {
	usable: boolean;
	width: number;
	height: number;
	sides: Record<Side, { depth: number; inner: number }>;
	corners: number[];
}

export interface EdgeReport {
	insets: CropInsets;
	/** Radius, in source pixels, of the black rounded corners; 0 when there are none. */
	cornerRadius: number;
	usableFrames: number;
}

function brightness(frame: Frame, x: number, y: number): number {
	const at = (y * frame.width + x) * 4;
	return Math.max(frame.data[at], frame.data[at + 1], frame.data[at + 2]);
}

function isBlackPixel(frame: Frame, x: number, y: number): boolean {
	const max = brightness(frame, x, y);
	if (max <= BLACK_MAX) return true;
	if (max > BLEED_MAX) return false;
	const at = (y * frame.width + x) * 4;
	const luma = 0.2126 * frame.data[at] + 0.7152 * frame.data[at + 1] + 0.0722 * frame.data[at + 2];
	return luma <= BLACK_MAX;
}

/** One line `offset` pixels in from a side, over its middle: the corners are judged apart. */
function readLine(frame: Frame, side: Side, offset: number) {
	const horizontal = side === "top" || side === "bottom";
	const length = horizontal ? frame.width : frame.height;
	const across = horizontal ? frame.height : frame.width;
	const fixed = side === "top" || side === "left" ? offset : across - 1 - offset;
	const from = Math.floor(length * 0.1);
	const to = Math.ceil(length * 0.9);
	let black = 0;
	let sum = 0;
	for (let i = from; i < to; i += 1) {
		const x = horizontal ? i : fixed;
		const y = horizontal ? fixed : i;
		if (isBlackPixel(frame, x, y)) black += 1;
		sum += brightness(frame, x, y);
	}
	return {
		isBlack: black / (to - from) >= LINE_BLACK_FRACTION,
		mean: sum / (to - from),
	};
}

function frameMean(frame: Frame): number {
	let sum = 0;
	let count = 0;
	const step = Math.max(1, Math.floor(Math.min(frame.width, frame.height) / 64));
	for (let y = 0; y < frame.height; y += step) {
		for (let x = 0; x < frame.width; x += step) {
			sum += brightness(frame, x, y);
			count += 1;
		}
	}
	return sum / count;
}

export function analyzeFrame(frame: Frame): FrameEdges {
	const sides = Object.fromEntries(
		SIDES.map((side) => {
			let depth = 0;
			let line = readLine(frame, side, 0);
			while (line.isBlack && depth <= MAX_EDGE_PX) {
				depth += 1;
				line = readLine(frame, side, depth);
			}
			return [side, { depth, inner: line.mean }];
		}),
	) as FrameEdges["sides"];
	// Corners are measured inside whatever straight edges this frame has.
	const inset = (side: Side) => (sides[side].depth <= MAX_EDGE_PX ? sides[side].depth : 0);
	const corners = CORNERS.map((corner) => {
		const right = corner.endsWith("Right");
		const bottom = corner.startsWith("bottom");
		const x0 = right ? frame.width - 1 - inset("right") : inset("left");
		const y0 = bottom ? frame.height - 1 - inset("bottom") : inset("top");
		let d = 0;
		while (
			d <= MAX_CORNER_DIAGONAL_PX &&
			brightness(frame, right ? x0 - d : x0 + d, bottom ? y0 - d : y0 + d) <= BLACK_MAX
		) {
			d += 1;
		}
		return d;
	});
	return {
		usable: frameMean(frame) >= DARK_FRAME_MEAN,
		width: frame.width,
		height: frame.height,
		sides,
		corners,
	};
}

export function combineEdges(frames: readonly FrameEdges[]): EdgeReport {
	const usable = frames.filter((frame) => frame.usable);
	const nothing = { insets: NO_INSETS, cornerRadius: 0, usableFrames: usable.length };
	if (usable.length < MIN_USABLE_FRAMES) return nothing;
	const insets = Object.fromEntries(
		SIDES.map((side) => {
			const depth = usable[0].sides[side].depth;
			const steady =
				depth > 0 &&
				depth <= MAX_EDGE_PX &&
				usable.every((f) => f.sides[side].depth === depth && f.sides[side].inner >= CONTENT_MIN);
			return [side, steady ? depth : 0];
		}),
	) as unknown as CropInsets;
	const diagonals = CORNERS.map((_, index) => {
		const runs = usable.map((frame) => frame.corners[index]);
		const low = Math.min(...runs);
		const high = Math.max(...runs);
		return low >= 2 && high <= MAX_CORNER_DIAGONAL_PX && high - low <= 2 ? low : 0;
	});
	// Window corners come in pairs at least; a single dark corner is something on screen.
	const found = diagonals.filter((d) => d > 0);
	// A circle of radius r leaves r * (1 - 1/√2) of the corner diagonal outside it.
	const cornerRadius =
		found.length >= 2 ? Math.ceil((Math.max(...found) + 0.5) / (1 - Math.SQRT1_2)) : 0;
	return { insets, cornerRadius, usableFrames: usable.length };
}
