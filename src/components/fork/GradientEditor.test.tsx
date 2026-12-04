// @vitest-environment jsdom
import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadGradients } from "@/lib/fork/gradient/library";
import { GradientEditor } from "./GradientEditor";

vi.mock("@/contexts/I18nContext", () => ({
	useScopedT: () => (key: string, vars?: Record<string, unknown>) =>
		vars ? `${key} ${Object.values(vars).join(" ")}` : key,
}));

const START = "linear-gradient(135deg, #e8ece2 0%, #a5b395 100%)";
const writes = vi.fn();

function Harness() {
	const [value, setValue] = useState(START);
	const write = (css: string) => {
		writes(css);
		setValue(css);
	};
	return (
		<GradientEditor
			value={value}
			disabled={false}
			onChange={write}
			onLiveChange={write}
			onCommit={() => undefined}
		/>
	);
}

const open = () => fireEvent.click(screen.getByRole("button", { name: "gradientEditor.title" }));
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (name: string, value: string) =>
	fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

describe("GradientEditor", () => {
	afterEach(() => {
		cleanup();
		localStorage.clear();
		writes.mockClear();
	});

	it("adds and removes stops, never going under two", () => {
		render(<Harness />);
		open();
		expect(screen.getByRole("button", { name: "gradientEditor.removeStop 1" })).toBeDisabled();
		click("gradientEditor.addStop");
		expect(writes.mock.lastCall?.[0]).toContain("50%");
		click("gradientEditor.removeStop 2");
		expect(writes.mock.lastCall?.[0]).toBe(START);
	});

	it("writes a typed HEX colour once it is complete", () => {
		render(<Harness />);
		open();
		type("gradientEditor.stopHex 1", "#ff00");
		expect(writes).not.toHaveBeenCalled();
		type("gradientEditor.stopHex 1", "#ff0000");
		expect(writes.mock.lastCall?.[0]).toBe("linear-gradient(135deg, #ff0000 0%, #a5b395 100%)");
	});

	it("imports pasted CSS and refuses what it cannot draw", () => {
		render(<Harness />);
		open();
		type("gradientEditor.cssPlaceholder", "conic-gradient(red, blue)");
		click("gradientEditor.cssApply");
		expect(screen.getByRole("alert")).toBeInTheDocument();
		expect(writes).not.toHaveBeenCalled();
		type("gradientEditor.cssPlaceholder", "background: radial-gradient(#000000, #ffffff);");
		click("gradientEditor.cssApply");
		expect(writes.mock.lastCall?.[0]).toBe(
			"radial-gradient(circle at 50% 50%, #000000 0%, #ffffff 100%)",
		);
	});

	it("saves, duplicates, renames and deletes saved gradients", () => {
		render(<Harness />);
		open();
		type("gradientEditor.namePlaceholder", "Sage");
		click("actions.save");
		expect(loadGradients().map((g) => g.name)).toEqual(["Sage"]);
		click("gradientEditor.duplicate: Sage");
		expect(loadGradients()).toHaveLength(2);
		click("gradientEditor.rename: Sage");
		const field = screen.getByDisplayValue("Sage");
		fireEvent.change(field, { target: { value: "Help Center" } });
		fireEvent.submit(field.closest("form") as HTMLFormElement);
		click("actions.delete: Help Center");
		click("actions.delete");
		expect(loadGradients().map((g) => g.name)).toEqual(["Sage gradientEditor.copySuffix"]);
		click("gradientEditor.apply Sage gradientEditor.copySuffix");
		expect(writes.mock.lastCall?.[0]).toBe(START);
	});
});
