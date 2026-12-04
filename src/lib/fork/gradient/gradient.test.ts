import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { createEmptyDocument } from "@/lib/ai-edition/schema";
import { buildSceneDescription } from "@/native/sceneDescription";
import {
	deleteGradient,
	duplicateGradient,
	GRADIENT_LIBRARY_KEY,
	loadGradients,
	saveGradient,
	storeGradients,
	updateGradient,
} from "./library";
import {
	addStop,
	DEFAULT_GRADIENT,
	type GradientSpec,
	gradientToCss,
	normalizeGradient,
	parseGradient,
	removeStop,
} from "./model";
import { encodeStoredPng, needsRaster, rasterWallpaper, sampleGradient } from "./raster";

const spec = (patch: Partial<GradientSpec> = {}): GradientSpec => ({
	...DEFAULT_GRADIENT,
	...patch,
});
const blackWhite = [
	{ color: "#000000", position: 0 },
	{ color: "#ffffff", position: 100 },
];
const pixel = (data: Uint8ClampedArray, width: number, x: number, y: number) =>
	Array.from(data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3));

describe("gradient model", () => {
	it("needs at least two stops and rejects colours it cannot paint", () => {
		expect(() => normalizeGradient(spec({ stops: [blackWhite[0]] }))).toThrow(/at least 2/);
		expect(() =>
			normalizeGradient(spec({ stops: [{ color: "tomato", position: 0 }, blackWhite[1]] })),
		).toThrow(/colour/);
	});

	it("orders and bounds stops and wraps the angle", () => {
		const result = normalizeGradient(
			spec({
				angle: -90,
				stops: [
					{ color: "#FFF", position: 140 },
					{ color: "#000000", position: -5 },
				],
			}),
		);
		expect(result.angle).toBe(270);
		expect(result.stops).toEqual(blackWhite);
	});

	it.each([
		spec(),
		spec({ type: "radial", center: { x: 20, y: 80 } }),
		spec({ angle: 33, stops: [...blackWhite, { color: "#ff0000", position: 40 }] }),
	])("round-trips through CSS ($type, $angle)", (value) => {
		const normal = normalizeGradient(value);
		const read = parseGradient(gradientToCss(value));
		expect(read?.stops).toEqual(normal.stops);
		expect(read?.type).toBe(normal.type);
		if (normal.type === "radial") expect(read?.center).toEqual(normal.center);
		else expect(read?.angle).toBe(normal.angle);
	});

	it("imports pasted CSS and keyword directions", () => {
		expect(
			parseGradient("background: linear-gradient(to right, #000, rgb(255, 255, 255));"),
		).toEqual(spec({ angle: 90, stops: blackWhite }));
	});

	it.each([
		"conic-gradient(#000, #fff)",
		"linear-gradient(135deg, #000, rgba(0,0,0,0.5))",
		"linear-gradient(135deg, #000, notacolor, #fff)",
		"linear-gradient(1turn, #000, #fff)",
		"url(http://example.com/a.png)",
		"#ffffff",
	])("refuses what it cannot edit faithfully: %s", (css) => {
		expect(parseGradient(css)).toBeNull();
	});

	it("adds a blended stop in the widest gap and never removes below two", () => {
		const three = addStop(spec({ stops: blackWhite }));
		expect(three.stops[1]).toEqual({ color: "#808080", position: 50 });
		expect(removeStop(three, 1).stops).toEqual(blackWhite);
		expect(removeStop(spec(), 0).stops).toHaveLength(2);
	});
});

describe("gradient rendering", () => {
	it("leaves what the compositor draws itself untouched", () => {
		expect(needsRaster(spec())).toBe(false);
		expect(rasterWallpaper(gradientToCss(spec()), 16 / 9)).toBeNull();
		expect(rasterWallpaper("#112233", 16 / 9)).toBeNull();
		expect(rasterWallpaper("/wallpapers/wallpaper1.jpg", 16 / 9)).toBeNull();
	});

	it("paints a radial gradient from its centre to the farthest corner", () => {
		const data = sampleGradient(spec({ type: "radial", stops: blackWhite }), 101, 51);
		expect(pixel(data, 101, 50, 25)[0]).toBeLessThan(5);
		expect(pixel(data, 101, 0, 0)[0]).toBeGreaterThan(245);
		expect(pixel(data, 101, 100, 50)[0]).toBeGreaterThan(245);
	});

	it("follows CSS angles for a many-stop linear gradient", () => {
		const stops = [0, 25, 50, 75, 100].map((position, i) => ({
			color: ["#000000", "#400000", "#800000", "#c00000", "#ff0000"][i],
			position,
		}));
		const data = sampleGradient(spec({ angle: 90, stops }), 200, 10);
		expect(pixel(data, 200, 0, 5)[0]).toBeLessThan(5);
		expect(Math.abs(pixel(data, 200, 50, 5)[0] - 0x40)).toBeLessThan(4);
		expect(pixel(data, 200, 199, 5)[0]).toBeGreaterThan(250);
	});

	it("writes a PNG whose pixels decode to what was sampled", () => {
		const rgba = sampleGradient(spec(), 300, 120);
		const png = Buffer.from(encodeStoredPng(rgba, 300, 120));
		const idat = png.indexOf("IDAT");
		const raw = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)));
		expect(raw.length).toBe((300 * 3 + 1) * 120);
		expect(Array.from(raw.subarray(1, 4))).toEqual(Array.from(rgba.subarray(0, 3)));
	});

	it("sends preview and export the same image for the same scene", () => {
		const wallpaper = gradientToCss(spec({ type: "radial" }));
		const document = {
			...createEmptyDocument({ projectId: "p", title: "t" }),
			legacyEditor: { wallpaper },
		};
		const first = buildSceneDescription(document).background;
		expect(first).toMatchObject({ kind: "image" });
		expect(first).toEqual(buildSceneDescription(structuredClone(document)).background);
		// The project keeps the editable CSS, never the painted image.
		expect(document.legacyEditor.wallpaper).toBe(wallpaper);
	});
});

describe("saved gradients", () => {
	const memory = () => {
		const values = new Map<string, string>();
		return {
			getItem: (key: string) => values.get(key) ?? null,
			setItem: (key: string, value: string) => void values.set(key, value),
		};
	};
	let id = 0;
	const makeId = () => `g${++id}`;

	it("saves, renames, edits, duplicates and deletes, and survives a restart", () => {
		const storage = memory();
		let list = saveGradient([], "  Calm   sage ", spec(), makeId);
		const first = list[0].id;
		list = updateGradient(list, first, { name: "Sage", spec: spec({ angle: 10 }) });
		list = duplicateGradient(list, first, "copy", makeId);
		storeGradients(list, storage);
		const reloaded = loadGradients(storage);
		expect(reloaded.map((g) => g.name)).toEqual(["Sage", "Sage copy"]);
		expect(reloaded[0].css).toContain("10deg");
		expect(deleteGradient(reloaded, first)).toHaveLength(1);
	});

	it("skips damaged entries and unknown versions instead of failing", () => {
		const storage = memory();
		storage.setItem(
			GRADIENT_LIBRARY_KEY,
			JSON.stringify({
				version: 1,
				gradients: [{ id: "a", name: "ok", css: gradientToCss(spec()) }, { id: "b" }],
			}),
		);
		expect(loadGradients(storage)).toHaveLength(1);
		storage.setItem(GRADIENT_LIBRARY_KEY, '{"version":99,"gradients":[]}');
		expect(loadGradients(storage)).toEqual([]);
		storage.setItem(GRADIENT_LIBRARY_KEY, "not json");
		expect(loadGradients(storage)).toEqual([]);
	});
});
