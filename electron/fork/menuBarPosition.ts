// A Mac with a camera notch hides whatever menu bar icons do not fit to its right, without
// telling anyone. A new icon goes to the left end of the row, so on a full menu bar it lands
// under the notch. Until the user has placed it, ask for a spot near the right end instead.

/** AppKit's own key for the app's first (and only) status item. */
export const POSITION_KEY = "NSStatusItem Preferred Position Item-0";
/** Points from the right edge of the screen. */
export const DEFAULT_POSITION = 250;

export interface PositionDefaults {
	getUserDefault(key: string, type: "double"): number;
	setUserDefault(key: string, type: "double", value: number): void;
}

/** Call before creating the tray. A position already saved (a Cmd-drag) is left alone. */
export function seedMenuBarPosition(defaults: PositionDefaults): void {
	// An unset number reads as 0.
	if (defaults.getUserDefault(POSITION_KEY, "double")) return;
	defaults.setUserDefault(POSITION_KEY, "double", DEFAULT_POSITION);
}
