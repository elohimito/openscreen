// Registers the fork's global recording shortcuts. Only ever unregisters its own, so the
// Open App shortcut (electron/globalShortcut.ts) is left alone.

import type { ShortcutRegistration } from "../../src/lib/fork/bridge";
import {
	GLOBAL_ACTIONS,
	type GlobalAction,
	type GlobalShortcutSettings,
} from "../../src/lib/fork/preferences";
import type { ShortcutBinding } from "../../src/lib/shortcuts";

export interface ShortcutRegistrar {
	register(accelerator: string, callback: () => void): boolean;
	unregister(accelerator: string): void;
}

export class GlobalShortcutManager {
	private registered: string[] = [];
	private statuses = Object.fromEntries(
		GLOBAL_ACTIONS.map((action) => [action, "unset"]),
	) as Record<GlobalAction, ShortcutRegistration>;
	private bindings: GlobalShortcutSettings | null = null;
	private suspended = false;

	constructor(
		private readonly registrar: ShortcutRegistrar,
		private readonly toAccelerator: (binding: ShortcutBinding) => string,
		private readonly onTrigger: (action: GlobalAction) => void,
	) {}

	apply(bindings: GlobalShortcutSettings): Record<GlobalAction, ShortcutRegistration> {
		this.bindings = bindings;
		this.release();
		for (const action of GLOBAL_ACTIONS) {
			const binding = bindings[action];
			if (!binding) {
				this.statuses[action] = "unset";
				continue;
			}
			if (this.suspended) continue;
			const accelerator = this.toAccelerator(binding);
			let ok = false;
			try {
				ok = this.registrar.register(accelerator, () => this.onTrigger(action));
			} catch (error) {
				console.warn(`[global-shortcuts] ${accelerator} was refused:`, error);
			}
			this.statuses[action] = ok ? "registered" : "failed";
			if (ok) this.registered.push(accelerator);
		}
		return this.getStatuses();
	}

	setSuspended(suspended: boolean): void {
		if (this.suspended === suspended) return;
		this.suspended = suspended;
		if (suspended) this.release();
		else if (this.bindings) this.apply(this.bindings);
	}

	getStatuses(): Record<GlobalAction, ShortcutRegistration> {
		return { ...this.statuses };
	}

	private release(): void {
		for (const accelerator of this.registered) this.registrar.unregister(accelerator);
		this.registered = [];
	}
}
