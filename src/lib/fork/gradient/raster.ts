// The compositor draws one kind of gradient itself: linear, up to four stops. A radial or a
// richer one is painted here into a PNG at the frame's shape and handed to the compositor as
// an image wallpaper, so preview, MP4, GIF, GPU and CPU paths all show the same pixels
// without any change to the shaders.

import { getLinearGradientPoints, getRadialGradientShape } from "@/lib/exporter/gradientParser";
import { type GradientSpec, NATIVE_MAX_STOPS, parseGradient } from "./model";

export function needsRaster(spec: GradientSpec): boolean {
	return spec.type === "radial" || spec.stops.length > NATIVE_MAX_STOPS;
}

/** RGBA pixels of the gradient on a `width` x `height` frame, following CSS geometry. */
export function sampleGradient(
	spec: GradientSpec,
	width: number,
	height: number,
): Uint8ClampedArray<ArrayBuffer> {
	const stops = spec.stops.map((s) => ({
		at: s.position / 100,
		rgb: [1, 3, 5].map((i) => Number.parseInt(s.color.slice(i, i + 2), 16)),
	}));
	const STEPS = 2048;
	const table = new Uint8ClampedArray(STEPS * 3);
	let next = 0;
	for (let i = 0; i < STEPS; i += 1) {
		const t = i / (STEPS - 1);
		while (next < stops.length && stops[next].at <= t) next += 1;
		const a = stops[Math.max(0, next - 1)];
		const b = stops[Math.min(stops.length - 1, next)];
		const span = b.at - a.at;
		const f = span > 0 ? Math.min(1, Math.max(0, (t - a.at) / span)) : 0;
		for (let c = 0; c < 3; c += 1) table[i * 3 + c] = a.rgb[c] + (b.rgb[c] - a.rgb[c]) * f;
	}

	let position: (x: number, y: number) => number;
	if (spec.type === "radial") {
		const { cx, cy, radius } = getRadialGradientShape(
			`circle at ${spec.center.x}% ${spec.center.y}%`,
			width,
			height,
		);
		position = (x, y) => Math.hypot(x - cx, y - cy) / (radius || 1);
	} else {
		const { x0, y0, x1, y1 } = getLinearGradientPoints(spec.angle, width, height);
		const dx = x1 - x0;
		const dy = y1 - y0;
		const length = dx * dx + dy * dy || 1;
		position = (x, y) => ((x - x0) * dx + (y - y0) * dy) / length;
	}

	const pixels = new Uint8ClampedArray(width * height * 4);
	let out = 0;
	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const t = Math.min(1, Math.max(0, position(x + 0.5, y + 0.5)));
			const at = Math.round(t * (STEPS - 1)) * 3;
			pixels[out++] = table[at];
			pixels[out++] = table[at + 1];
			pixels[out++] = table[at + 2];
			pixels[out++] = 255;
		}
	}
	return pixels;
}

const CANVAS_LONG_SIDE = 1280;
/** Without a canvas (the MCP server runs in the main process) the PNG is stored uncompressed. */
const STORED_LONG_SIDE = 640;

function rasterSize(aspect: number, longSide: number) {
	const safe = Number.isFinite(aspect) && aspect > 0 ? aspect : 16 / 9;
	return safe >= 1
		? { width: longSide, height: Math.max(2, Math.round(longSide / safe)) }
		: { width: Math.max(2, Math.round(longSide * safe)), height: longSide };
}

function canvasPng(spec: GradientSpec, aspect: number): string | null {
	if (typeof document === "undefined") return null;
	const { width, height } = rasterSize(aspect, CANVAS_LONG_SIDE);
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	let context: CanvasRenderingContext2D | null = null;
	try {
		context = canvas.getContext("2d");
	} catch {
		return null;
	}
	if (!context) return null;
	context.putImageData(new ImageData(sampleGradient(spec, width, height), width, height), 0, 0);
	return canvas.toDataURL("image/png");
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
	let c = n;
	for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
	return c >>> 0;
});

function crc32(bytes: Uint8Array): number {
	let c = 0xffffffff;
	for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
	return (c ^ 0xffffffff) >>> 0;
}

const uint32 = (value: number) => [
	(value >>> 24) & 255,
	(value >>> 16) & 255,
	(value >>> 8) & 255,
	value & 255,
];

function chunk(type: string, data: Uint8Array): Uint8Array {
	const body = new Uint8Array(4 + data.length);
	body.set([...type].map((c) => c.charCodeAt(0)));
	body.set(data, 4);
	const out = new Uint8Array(12 + data.length);
	out.set(uint32(data.length));
	out.set(body, 4);
	out.set(uint32(crc32(body)), 8 + data.length);
	return out;
}

/** An RGB PNG with stored (uncompressed) deflate blocks: no canvas and no zlib needed. */
export function encodeStoredPng(
	rgba: Uint8ClampedArray,
	width: number,
	height: number,
): Uint8Array {
	const raw = new Uint8Array((width * 3 + 1) * height);
	let at = 0;
	for (let y = 0; y < height; y += 1) {
		raw[at++] = 0;
		for (let x = 0; x < width; x += 1) {
			const from = (y * width + x) * 4;
			raw[at++] = rgba[from];
			raw[at++] = rgba[from + 1];
			raw[at++] = rgba[from + 2];
		}
	}
	const BLOCK = 0xffff;
	const blocks = Math.max(1, Math.ceil(raw.length / BLOCK));
	const zlib = new Uint8Array(2 + raw.length + blocks * 5 + 4);
	zlib.set([0x78, 0x01]);
	let out = 2;
	for (let i = 0; i < blocks; i += 1) {
		const part = raw.subarray(i * BLOCK, (i + 1) * BLOCK);
		zlib.set(
			[
				i === blocks - 1 ? 1 : 0,
				part.length & 255,
				part.length >> 8,
				~part.length & 255,
				(~part.length >> 8) & 255,
			],
			out,
		);
		zlib.set(part, out + 5);
		out += 5 + part.length;
	}
	let s1 = 1;
	let s2 = 0;
	for (const byte of raw) {
		s1 = (s1 + byte) % 65521;
		s2 = (s2 + s1) % 65521;
	}
	zlib.set(uint32(((s2 << 16) | s1) >>> 0), out);

	const header = new Uint8Array([...uint32(width), ...uint32(height), 8, 2, 0, 0, 0]);
	const parts = [
		new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
		chunk("IHDR", header),
		chunk("IDAT", zlib),
		chunk("IEND", new Uint8Array()),
	];
	const png = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
	let offset = 0;
	for (const part of parts) {
		png.set(part, offset);
		offset += part.length;
	}
	return png;
}

function storedPng(spec: GradientSpec, aspect: number): string {
	const { width, height } = rasterSize(aspect, STORED_LONG_SIDE);
	const png = encodeStoredPng(sampleGradient(spec, width, height), width, height);
	let binary = "";
	for (let i = 0; i < png.length; i += 0x8000) {
		binary += String.fromCharCode(...png.subarray(i, i + 0x8000));
	}
	return `data:image/png;base64,${btoa(binary)}`;
}

// The scene is rebuilt on every edit, and the compositor reloads an image only when its path
// changes: the same gradient on the same frame must answer the same string, cheaply.
const cache = new Map<string, string>();
const CACHE_LIMIT = 16;

/**
 * The image a wallpaper has to travel as, or null when the compositor can draw the string
 * itself (every colour, image and simple linear gradient, which stay exactly as upstream).
 */
export function rasterWallpaper(wallpaper: string, aspect: number): string | null {
	if (!/^(linear|radial)-gradient\(/i.test(wallpaper.trim())) return null;
	const spec = parseGradient(wallpaper);
	if (!spec || !needsRaster(spec)) return null;
	const key = `${wallpaper}|${aspect.toFixed(4)}`;
	let url = cache.get(key);
	if (url === undefined) {
		url = canvasPng(spec, aspect) ?? storedPng(spec, aspect);
		if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
		cache.set(key, url);
	}
	return url;
}
