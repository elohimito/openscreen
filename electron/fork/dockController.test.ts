import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DOCK_HIDE_GUARD_MS, DockController } from "./dockController";

function fakeDock(visible: boolean) {
	const dock = {
		visible,
		show: vi.fn(() => {
			dock.visible = true;
		}),
		hide: vi.fn(() => {
			dock.visible = false;
		}),
		isVisible: () => dock.visible,
	};
	return dock;
}

describe("DockController", () => {
	beforeEach(() => vi.useFakeTimers());
	afterEach(() => vi.useRealTimers());

	it("holds back a hide that follows a show too closely", async () => {
		const dock = fakeDock(false);
		const controller = new DockController(dock);
		await controller.apply(true);
		await controller.apply(false);
		expect(dock.hide).not.toHaveBeenCalled();
		vi.advanceTimersByTime(DOCK_HIDE_GUARD_MS);
		expect(dock.visible).toBe(false);
	});

	it("drops a held hide when a window opens again", async () => {
		const dock = fakeDock(false);
		const controller = new DockController(dock);
		await controller.apply(true);
		await controller.apply(false);
		await controller.apply(true);
		vi.advanceTimersByTime(DOCK_HIDE_GUARD_MS * 2);
		expect(dock.visible).toBe(true);
	});

	it("does nothing when the Dock already matches", async () => {
		const dock = fakeDock(true);
		const controller = new DockController(dock);
		await controller.apply(true);
		expect(dock.show).not.toHaveBeenCalled();
		await controller.apply(false);
		expect(dock.hide).toHaveBeenCalledTimes(1);
	});
});
