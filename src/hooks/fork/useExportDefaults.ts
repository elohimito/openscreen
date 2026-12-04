import { useEffect, useRef } from "react";
import { loadUserPreferences, type UserPreferences } from "@/lib/userPreferences";

type ExportDefaults = Pick<UserPreferences, "exportFormat" | "exportQuality">;

/**
 * Calls back when the export defaults are changed in another window (Settings). Other
 * preference writes leave the choices made in the dialog alone.
 */
export function useExportDefaults(onChange: (defaults: ExportDefaults) => void): void {
	const apply = useRef(onChange);
	apply.current = onChange;
	useEffect(() => {
		let seen: ExportDefaults = loadUserPreferences();
		const onStorage = () => {
			const next = loadUserPreferences();
			if (next.exportFormat === seen.exportFormat && next.exportQuality === seen.exportQuality) {
				return;
			}
			seen = next;
			apply.current(next);
		};
		window.addEventListener("storage", onStorage);
		return () => window.removeEventListener("storage", onStorage);
	}, []);
}
