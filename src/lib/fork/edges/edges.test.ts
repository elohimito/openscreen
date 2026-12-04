import { describe, expect, it } from "vitest";
import { createEmptyDocument } from "@/lib/ai-edition/schema";
import { getEditorSettings } from "@/lib/ai-edition/store/editorSettings";
import { applyCapturePreferences, cropToInsets, insetsToCrop, roundnessToCover } from "./crop";
import { analyzeFrame, combineEdges, type Frame } from "./detect";

const W = 320;
const H = 200;
type Pixel = (x: number, y: number) => number;

function frame(value: Pixel): Frame {
	const data = new Uint8ClampedArray(W * H * 4);
	for (let y = 0; y < H; y += 1) {
		for (let x = 0; x < W; x += 1) {
			const v = value(x, y);
			data.set([v, v, v, 255], (y * W + x) * 4);
		}
	}
	return { width: W, height: H, data };
}

const detect = (...pixels: Pixel[]) => combineEdges(pixels.map((p) => analyzeFrame(frame(p))));
const thrice = (pixel: Pixel) => detect(pixel, pixel, pixel);

/** A window with rounded corners of radius r: black outside the arc. */
const rounded =
	(r: number): Pixel =>
	(x, y) => {
		const dx = Math.max(r - x - 0.5, x + 0.5 - (W - r), 0);
		const dy = Math.max(r - y - 0.5, y + 0.5 - (H - r), 0);
		return Math.hypot(dx, dy) > r ? 0 : 200;
	};

describe("black edge detection", () => {
	it("finds a thin black column and row", () => {
		const report = thrice((x, y) => (x >= W - 2 || y >= H - 1 ? 0 : 220));
		expect(report.insets).toEqual({ top: 0, bottom: 1, left: 0, right: 2 });
	});

	it("leaves dark interfaces, letterboxes and dark gray borders alone", () => {
		const none = { top: 0, bottom: 0, left: 0, right: 0 };
		expect(thrice((x) => (x >= W - 40 ? 0 : 220)).insets).toEqual(none);
		expect(thrice((x) => (x >= W - 2 ? 30 : 220)).insets).toEqual(none);
		// Black followed by a near-black interface is not a step.
		expect(thrice((x) => (x >= W - 2 ? 0 : x >= W - 60 ? 18 : 220)).insets).toEqual(none);
		expect(thrice(() => 0).insets).toEqual(none);
	});

	it("counts a black column that 4:2:0 video tinted with its neighbour's color", () => {
		// Measured from a decoded H.264 frame: black beside saturated blue.
		const columns = [
			[0, 0, 6],
			[0, 4, 34],
		];
		const tinted = frame(() => 0);
		for (let y = 0; y < H; y += 1) {
			for (let x = 0; x < W; x += 1) {
				tinted.data.set(columns[W - 1 - x] ?? [45, 103, 207], (y * W + x) * 4);
			}
		}
		const edges = analyzeFrame(tinted);
		expect(combineEdges([edges, edges, edges]).insets.right).toBe(2);
	});

	it("needs the edge in every sampled frame, and enough frames", () => {
		const edged: Pixel = (x) => (x >= W - 2 ? 0 : 220);
		const clean: Pixel = () => 220;
		expect(detect(edged, edged, clean).insets.right).toBe(0);
		expect(detect(edged, edged).insets.right).toBe(0);
		// A black fade between does not count against it.
		expect(detect(edged, () => 0, edged, edged).insets.right).toBe(2);
	});

	it("measures black rounded corners without cropping for them", () => {
		const report = thrice(rounded(20));
		expect(report.insets).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
		expect(report.cornerRadius).toBeGreaterThanOrEqual(18);
		expect(report.cornerRadius).toBeLessThanOrEqual(26);
	});
});

describe("insets as crop", () => {
	const source = { width: 2000, height: 1200 };

	it("round-trips pixels through the crop fractions", () => {
		const insets = { top: 1, bottom: 2, left: 3, right: 4 };
		const crop = insetsToCrop(insets, source);
		expect(cropToInsets(crop ?? undefined, source)).toEqual(insets);
		expect(insetsToCrop({ top: 0, bottom: 0, left: 0, right: 0 }, source)).toBeNull();
		expect(insetsToCrop({ top: 700, bottom: 0, left: 0, right: 0 }, source)).toBeNull();
	});

	it("rounds corners enough to cover the window's at output size", () => {
		expect(roundnessToCover(20, { width: 2000, height: 1200 }, 0)).toBe(19);
		expect(roundnessToCover(0, source, 20)).toBe(0);
	});

	it("applies preferences to a new take only, keeping a crop someone made", () => {
		const base = createEmptyDocument({ projectId: "p", title: "t" });
		const clip = {
			id: "c",
			assetId: "a",
			sourceStartSec: 0,
			sourceEndSec: 5,
			timelineStartSec: 0,
			timelineEndSec: 5,
		};
		const doc = {
			...base,
			timeline: { ...base.timeline, clips: [clip] },
			legacyEditor: {
				padding: 20,
				borderRadius: 4,
				brandCapture: {
					cropEnabled: true,
					insets: { top: 10, bottom: 0, left: 0, right: 0 },
					edgeCorrection: true,
				},
			},
		} as unknown as typeof base;
		const report = {
			insets: { top: 0, bottom: 0, left: 0, right: 2 },
			cornerRadius: 30,
			usableFrames: 7,
		};
		const next = applyCapturePreferences(doc, "a", source, report);
		expect(cropToInsets(next.timeline.clips[0].cropRegion, source)).toEqual({
			top: 10,
			bottom: 0,
			left: 0,
			right: 2,
		});
		expect(getEditorSettings(next).borderRadius).toBeGreaterThan(4);
		const mine = { x: 0.1, y: 0.1, width: 0.5, height: 0.5 };
		const cropped = {
			...doc,
			timeline: { ...doc.timeline, clips: [{ ...doc.timeline.clips[0], cropRegion: mine }] },
		};
		expect(
			applyCapturePreferences(cropped, "a", source, report).timeline.clips[0].cropRegion,
		).toEqual(mine);
		expect(
			applyCapturePreferences({ ...doc, legacyEditor: null }, "a", source, report).timeline,
		).toBe(doc.timeline);
	});
});
