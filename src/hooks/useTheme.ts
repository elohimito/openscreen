import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
	getTheme,
	setAppearance,
	startAppearance,
	subscribeTheme,
	type Theme,
} from "@/lib/fork/appearance";

export type { Theme };

/** The effective theme. `toggle` and `setTheme` set an explicit appearance preference. */
export function useTheme(): { theme: Theme; toggle: () => void; setTheme: (t: Theme) => void } {
	const theme = useSyncExternalStore(subscribeTheme, getTheme);

	useEffect(() => {
		startAppearance();
	}, []);

	const setTheme = useCallback((next: Theme) => {
		setAppearance(next).catch((error) => console.warn("[appearance] could not save:", error));
	}, []);

	const toggle = useCallback(() => {
		setTheme(getTheme() === "dark" ? "light" : "dark");
	}, [setTheme]);

	return { theme, toggle, setTheme };
}
