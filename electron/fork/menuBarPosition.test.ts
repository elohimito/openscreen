import { describe, expect, it, vi } from "vitest";
import { DEFAULT_POSITION, POSITION_KEY, seedMenuBarPosition } from "./menuBarPosition";

describe("seedMenuBarPosition", () => {
	it("places an icon that has no saved position", () => {
		const setUserDefault = vi.fn();
		seedMenuBarPosition({ getUserDefault: () => 0, setUserDefault });
		expect(setUserDefault).toHaveBeenCalledWith(POSITION_KEY, "double", DEFAULT_POSITION);
	});

	it("keeps the position the user dragged the icon to", () => {
		const setUserDefault = vi.fn();
		seedMenuBarPosition({ getUserDefault: () => 612, setUserDefault });
		expect(setUserDefault).not.toHaveBeenCalled();
	});
});
