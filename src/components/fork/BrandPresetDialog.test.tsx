// @vitest-environment jsdom
import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseStylePresetAppearance } from "@/lib/ai-edition/stylePresets";
import { parseBrandSettings } from "@/lib/fork/brand/settings";
import { BrandPresetDialog, draftFrom } from "./BrandPresetDialog";

vi.mock("@/contexts/I18nContext", () => ({
	useScopedT: () => (key: string) => key,
}));

describe("BrandPresetDialog", () => {
	afterEach(cleanup);

	it("builds a valid preset from scratch", async () => {
		const onSave = vi.fn(async () => {});
		render(
			<BrandPresetDialog
				title="New"
				initial={draftFrom()}
				onClose={() => undefined}
				onSave={onSave}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "actions.save" }));
		expect(screen.getByRole("alert")).toHaveTextContent("stylePresets.nameRequired");
		fireEvent.change(screen.getByRole("textbox", { name: "stylePresets.namePlaceholder" }), {
			target: { value: "  Demo " },
		});
		fireEvent.change(screen.getByRole("combobox", { name: "exportQuality.title" }), {
			target: { value: "qhd" },
		});
		fireEvent.click(screen.getByRole("button", { name: "brandPresets.showWebcam" }));
		fireEvent.click(screen.getByRole("button", { name: "actions.save" }));
		await waitFor(() => expect(onSave).toHaveBeenCalled());
		const [draft] = onSave.mock.lastCall as unknown as [ReturnType<typeof draftFrom>];
		expect(draft.name).toBe("Demo");
		expect(draft.brand.export.quality).toBe("qhd");
		expect(draft.appearance.webcamLayoutPreset).toBe("no-webcam");
		expect(() => parseStylePresetAppearance(draft.appearance)).not.toThrow();
		expect(parseBrandSettings(draft.brand)).toEqual(draft.brand);
	});

	it("shows why a save was refused and stays open", async () => {
		render(
			<BrandPresetDialog
				title="New"
				initial={{ ...draftFrom(), name: "Taken" }}
				onClose={() => undefined}
				onSave={async () => {
					throw new Error("name taken");
				}}
			/>,
		);
		fireEvent.click(screen.getByRole("button", { name: "actions.save" }));
		expect(await screen.findByText("name taken")).toBeInTheDocument();
	});
});
