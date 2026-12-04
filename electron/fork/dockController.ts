// Applies the wanted Dock icon visibility.
//
// Electron drops a `dock.hide()` that comes within a second of a `dock.show()`: turning
// an accessory app back into a regular one is asynchronous in AppKit. So an early hide is
// held back and applied once that second has passed, unless a show overtook it.

export const DOCK_HIDE_GUARD_MS = 1100;

export interface DockLike {
	show(): Promise<void> | void;
	hide(): void;
	isVisible(): boolean;
}

export class DockController {
	private shownAt = Number.NEGATIVE_INFINITY;
	private pendingHide: ReturnType<typeof setTimeout> | null = null;

	constructor(
		private readonly dock: DockLike,
		private readonly now: () => number = Date.now,
	) {}

	/** Call when something else showed the Dock icon, so a following hide waits it out. */
	noteShown(): void {
		this.shownAt = this.now();
	}

	async apply(visible: boolean): Promise<void> {
		if (this.pendingHide) {
			clearTimeout(this.pendingHide);
			this.pendingHide = null;
		}
		if (visible) {
			if (this.dock.isVisible()) return;
			this.shownAt = this.now();
			await this.dock.show();
			return;
		}
		const wait = this.shownAt + DOCK_HIDE_GUARD_MS - this.now();
		if (wait > 0) {
			this.pendingHide = setTimeout(() => {
				this.pendingHide = null;
				this.dock.hide();
			}, wait);
			return;
		}
		if (this.dock.isVisible()) this.dock.hide();
	}
}
