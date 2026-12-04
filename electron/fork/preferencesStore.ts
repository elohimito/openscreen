// `fork-settings.json` in userData. Its own file, so upstream's settings code and this
// fork's never write over each other.

import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type ForkPreferences, parseForkPreferences } from "../../src/lib/fork/preferences";
import { renameSyncWithFallback } from "../atomic-rename";

export const FORK_SETTINGS_FILE = "fork-settings.json";

export class ForkPreferencesStore {
	private cached: ForkPreferences | null = null;

	constructor(private readonly userData: string) {}

	get(): ForkPreferences {
		if (this.cached) return this.cached;
		let raw: unknown = null;
		try {
			raw = JSON.parse(readFileSync(path.join(this.userData, FORK_SETTINGS_FILE), "utf8"));
		} catch {
			// Missing or unreadable: the defaults.
		}
		this.cached = parseForkPreferences(raw);
		return this.cached;
	}

	/** Applies the change for this run even when the disk refuses it. */
	update(patch: Partial<ForkPreferences>): ForkPreferences {
		const next = parseForkPreferences({ ...this.get(), ...patch });
		this.cached = next;
		const destination = path.join(this.userData, FORK_SETTINGS_FILE);
		const temporary = `${destination}.${process.pid}.tmp`;
		try {
			writeFileSync(temporary, `${JSON.stringify(next, null, 2)}\n`, "utf8");
			renameSyncWithFallback(temporary, destination);
		} catch (error) {
			console.warn("[fork-settings] could not save:", error);
		} finally {
			rmSync(temporary, { force: true });
		}
		return next;
	}
}
