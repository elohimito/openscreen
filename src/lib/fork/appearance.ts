// The renderer's side of the appearance setting. In the app, main sets
// `nativeTheme.themeSource`, which is what `prefers-color-scheme` answers here, so every
// window only has to follow that media query. Only chrome is themed: recordings,
// composition backgrounds, brand colors and exports read no CSS token.

import { forkApi } from "./bridge";
import { type AppearancePreference, isAppearancePreference } from "./preferences";

export type Theme = "light" | "dark";

/** Where upstream kept its light/dark choice. Read once, to carry it over. */
export const LEGACY_THEME_KEY = "openscreen-theme";
export const MIGRATED_KEY = "openscreen-appearance-synced";
/** The preference itself, only where there is no main process (the browser dev shell). */
export const BROWSER_PREFERENCE_KEY = "openscreen-appearance";

const TRANSPARENT_WINDOWS = [
	"hud-overlay",
	"source-selector",
	"countdown-overlay",
	"camera-preview",
];

let current: Theme | null = null;
let started = false;
const listeners = new Set<() => void>();

function read(key: string): string | null {
	try {
		return localStorage.getItem(key);
	} catch {
		return null;
	}
}

function write(key: string, value: string): void {
	try {
		localStorage.setItem(key, value);
	} catch {
		// Storage may be unavailable.
	}
}

function darkQuery(): MediaQueryList | null {
	return typeof window.matchMedia === "function"
		? window.matchMedia("(prefers-color-scheme: dark)")
		: null;
}

export function resolveTheme(preference: AppearancePreference, systemDark: boolean): Theme {
	if (preference === "system") return systemDark ? "dark" : "light";
	return preference;
}

function legacyTheme(): Theme | null {
	const value = read(LEGACY_THEME_KEY);
	return value === "light" || value === "dark" ? value : null;
}

function browserPreference(): AppearancePreference {
	const stored = read(BROWSER_PREFERENCE_KEY);
	return isAppearancePreference(stored) ? stored : (legacyTheme() ?? "system");
}

/** What the app should look like right now. */
function wantedTheme(): Theme {
	const systemDark = darkQuery()?.matches === true;
	return resolveTheme(forkApi() ? "system" : browserPreference(), systemDark);
}

function isOpaqueWindow(): boolean {
	const params = new URLSearchParams(window.location.search);
	return (
		params.get("showNotes") !== "true" &&
		!TRANSPARENT_WINDOWS.includes(params.get("windowType") ?? "")
	);
}

export function applyTheme(theme: Theme): void {
	const root = document.documentElement;
	if (theme === "dark") root.setAttribute("data-theme", "dark");
	else root.removeAttribute("data-theme");
	// index.css's shadcn/Tailwind tokens hang off `.dark`; design-tokens.css off data-theme.
	root.classList.toggle("dark", theme === "dark");
	// Native form controls and scrollbars. Not on see-through windows, where a dark
	// scheme can give the page an opaque canvas.
	if (isOpaqueWindow()) root.style.colorScheme = theme;

	// The native Windows/Linux window controls, from the tokens just switched. No-op on macOS.
	const css = getComputedStyle(root);
	window.electronAPI?.setTitleBarOverlay?.(
		css.getPropertyValue("--bg").trim(),
		css.getPropertyValue("--muted").trim(),
	);

	const changed = current !== theme;
	current = theme;
	if (changed) for (const listener of listeners) listener();
}

/** Applies the theme and keeps following it. Safe to call more than once. */
export function startAppearance(): void {
	if (started) return;
	started = true;
	darkQuery()?.addEventListener("change", () => applyTheme(wantedTheme()));
	// Another window changed the browser-shell preference.
	window.addEventListener("storage", (event) => {
		if (event.key === BROWSER_PREFERENCE_KEY) applyTheme(wantedTheme());
	});

	const api = forkApi();
	const legacy = legacyTheme();
	if (!api || !legacy || read(MIGRATED_KEY)) {
		applyTheme(wantedTheme());
		return;
	}
	applyTheme(legacy);
	api
		.migrateAppearance(legacy)
		.then((state) => {
			write(MIGRATED_KEY, "1");
			// A preference was already stored, and it wins over the old one.
			if (state.appearance !== legacy) applyTheme(wantedTheme());
		})
		.catch((error) => console.warn("[appearance] could not carry the old theme over:", error));
}

export function getTheme(): Theme {
	return current ?? wantedTheme();
}

export function subscribeTheme(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export async function setAppearance(preference: AppearancePreference): Promise<void> {
	const api = forkApi();
	if (api) {
		write(MIGRATED_KEY, "1");
		await api.setAppearance(preference);
		return;
	}
	write(BROWSER_PREFERENCE_KEY, preference);
	applyTheme(wantedTheme());
}

export function getBrowserPreference(): AppearancePreference {
	return browserPreference();
}

/** For tests. */
export function resetAppearanceForTests(): void {
	current = null;
	started = false;
	listeners.clear();
}
