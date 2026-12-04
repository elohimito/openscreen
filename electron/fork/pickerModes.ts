// What the next presentation of Apple's picker may offer: "Record Entire Screen" and
// "Record a Window" in the menu bar narrow it, once.

export type PickerMode = "display" | "window";

/** A request nobody presented with must not narrow a later, unrelated pick. */
export const PICKER_MODES_TTL_MS = 10_000;

const ALL: readonly PickerMode[] = ["display", "window"];

let pending: { modes: PickerMode[]; until: number } | null = null;

export function setNextPickerModes(modes: PickerMode[], now = Date.now()): void {
	pending = { modes, until: now + PICKER_MODES_TTL_MS };
}

export function takePickerModes(now = Date.now()): PickerMode[] {
	const request = pending;
	pending = null;
	return request && now <= request.until ? request.modes : [...ALL];
}
