import { describe, expect, it, vi } from "vitest";
import { DEFAULT_GLOBAL_SHORTCUTS } from "../../src/lib/fork/preferences";
import { GlobalShortcutManager } from "./globalShortcutManager";

function setup(refused: string[] = []) {
	const held = new Map<string, () => void>();
	const registrar = {
		register: vi.fn((accelerator: string, callback: () => void) => {
			if (refused.includes(accelerator)) return false;
			held.set(accelerator, callback);
			return true;
		}),
		unregister: vi.fn((accelerator: string) => {
			held.delete(accelerator);
		}),
	};
	const triggered = vi.fn();
	const manager = new GlobalShortcutManager(registrar, (binding) => binding.key, triggered);
	return { manager, registrar, held, triggered };
}

const bindings = {
	...DEFAULT_GLOBAL_SHORTCUTS,
	startRecording: { key: "a", ctrl: true },
	stopRecording: { key: "b", ctrl: true },
};

describe("GlobalShortcutManager", () => {
	it("registers what is set and reports what was refused", () => {
		const { manager, held, triggered } = setup(["b"]);
		expect(manager.apply(bindings)).toEqual({
			startRecording: "registered",
			stopRecording: "failed",
			togglePause: "unset",
			openSourceSelector: "unset",
		});
		held.get("a")?.();
		expect(triggered).toHaveBeenCalledWith("startRecording");
	});

	it("only ever unregisters its own", () => {
		const { manager, registrar } = setup(["b"]);
		manager.apply(bindings);
		manager.apply(DEFAULT_GLOBAL_SHORTCUTS);
		expect(registrar.unregister.mock.calls).toEqual([["a"]]);
	});

	it("releases while suspended and takes them back", () => {
		const { manager, held } = setup();
		manager.apply(bindings);
		manager.setSuspended(true);
		expect(held.size).toBe(0);
		manager.setSuspended(false);
		expect([...held.keys()]).toEqual(["a", "b"]);
	});

	it("treats a registrar that throws as a refusal", () => {
		const manager = new GlobalShortcutManager(
			{
				register: () => {
					throw new Error("bad accelerator");
				},
				unregister: vi.fn(),
			},
			(binding) => binding.key,
			vi.fn(),
		);
		expect(manager.apply(bindings).startRecording).toBe("failed");
	});
});
