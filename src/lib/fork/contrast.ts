// WCAG 2.1 contrast of design tokens, for the test that guards both themes.

export interface Rgba {
	r: number;
	g: number;
	b: number;
	a: number;
}

export type Tokens = Map<string, string>;

function readBlock(css: string, selector: string): Tokens {
	const start = css.indexOf(`\n${selector} {`);
	if (start < 0) throw new Error(`No ${selector} block`);
	const end = css.indexOf("\n}", start);
	const body = css.slice(css.indexOf("{", start) + 1, end).replace(/\/\*[\s\S]*?\*\//g, "");
	const tokens: Tokens = new Map();
	for (const match of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
		tokens.set(match[1], match[2].trim());
	}
	return tokens;
}

/** The two themes of design-tokens.css. Dark inherits whatever it does not override. */
export function parseThemes(css: string): { light: Tokens; dark: Tokens } {
	const text = css.replace(/\r\n/g, "\n");
	const light = readBlock(text, ":root:root");
	const dark = new Map([...light, ...readBlock(text, ':root[data-theme="dark"]')]);
	return { light, dark };
}

export function parseColor(value: string, tokens: Tokens = new Map()): Rgba {
	const reference = /^var\((--[\w-]+)\)$/.exec(value);
	if (reference) {
		const next = tokens.get(reference[1]);
		if (next === undefined) throw new Error(`Unknown token ${reference[1]}`);
		return parseColor(next, tokens);
	}
	const hex = /^#([0-9a-f]{6})$/i.exec(value);
	if (hex) {
		const number = Number.parseInt(hex[1], 16);
		return { r: number >> 16, g: (number >> 8) & 255, b: number & 255, a: 1 };
	}
	const rgb = /^rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\s*\)$/.exec(value);
	if (rgb) {
		return { r: +rgb[1], g: +rgb[2], b: +rgb[3], a: rgb[4] === undefined ? 1 : +rgb[4] };
	}
	throw new Error(`Not a color: ${value}`);
}

/** `top` painted over an opaque `bottom`. */
export function composite(top: Rgba, bottom: Rgba): Rgba {
	const mix = (a: number, b: number) => a * top.a + b * (1 - top.a);
	return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}

function luminance({ r, g, b }: Rgba): number {
	const channel = (value: number) => {
		const s = value / 255;
		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/**
 * Contrast of a text color on a stack of backgrounds, listed from the bottom one
 * (opaque) upwards.
 */
export function contrastRatio(foreground: Rgba, ...backgrounds: Rgba[]): number {
	const [base, ...layers] = backgrounds;
	const background = layers.reduce((under, layer) => composite(layer, under), base);
	const first = luminance(composite(foreground, background));
	const second = luminance(background);
	return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}
