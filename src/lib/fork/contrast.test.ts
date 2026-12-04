import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseColor, parseThemes } from "./contrast";

const themes = parseThemes(
	readFileSync(path.resolve(__dirname, "../../styles/design-tokens.css"), "utf8"),
);

/** [foreground, ...backgrounds from the bottom one up] */
type Pair = [string, ...string[]];

const TEXT: Pair[] = [
	["--fg", "--bg"],
	["--fg", "--surface"],
	["--fg-2", "--surface"],
	["--fg-2", "--surface-1"],
	["--muted", "--surface"],
	["--danger-text", "--surface"],
	["--hud-fg", "--hud-bg"],
	["--hud-fg", "--hud-surface"],
	["--hud-fg-strong", "--hud-surface"],
	["--hud-text", "--hud-surface"],
	["--hud-text-soft", "--hud-surface"],
	["--hud-text-faint", "--hud-surface"],
	["--hud-icon-aux", "--hud-surface"],
	["--hud-icon", "--picker-bg"],
	["--hud-fg", "--picker-card"],
	["--hud-fg", "--picker-bg", "--picker-badge"],
	["--perm-fg", "--perm-card"],
	["--perm-fg", "--perm-button"],
	["--perm-muted", "--perm-bg"],
	["--perm-muted", "--perm-card"],
	["--perm-muted", "--perm-chip"],
	["--perm-detail", "--perm-card"],
	["--tooltip-fg", "--bg", "--tooltip-bg"],
	["--tooltip-chip-fg", "--bg", "--tooltip-bg", "--tooltip-chip-bg"],
];

/** Icons and large text: WCAG asks 3:1. */
const ICONS: Pair[] = [
	["--hud-icon", "--hud-bg"],
	["--hud-accent", "--hud-bg"],
	["--hud-danger", "--hud-bg"],
	["--hud-warn", "--hud-bg"],
	["--hud-update", "--hud-bg"],
	["--hud-accent", "--perm-card"],
];

describe.each(["light", "dark"] as const)("%s theme contrast", (name) => {
	const tokens = themes[name];
	const ratio = ([foreground, ...backgrounds]: Pair) => {
		const color = (token: string) => parseColor(`var(${token})`, tokens);
		return contrastRatio(color(foreground), ...backgrounds.map(color));
	};

	it.each(TEXT)("text %s on %s reaches 4.5:1", (...pair) => {
		expect(ratio(pair as Pair)).toBeGreaterThanOrEqual(4.5);
	});

	it.each(ICONS)("icon %s on %s reaches 3:1", (...pair) => {
		expect(ratio(pair as Pair)).toBeGreaterThanOrEqual(3);
	});

	it("keeps the ink on mint buttons readable", () => {
		expect(
			contrastRatio(parseColor("#08090d"), parseColor("var(--accent)", tokens)),
		).toBeGreaterThanOrEqual(4.5);
	});
});

describe("contrastRatio", () => {
	it("matches the WCAG extremes", () => {
		expect(contrastRatio(parseColor("#000000"), parseColor("#ffffff"))).toBeCloseTo(21, 5);
		expect(contrastRatio(parseColor("#777777"), parseColor("#777777"))).toBeCloseTo(1, 5);
	});
});
