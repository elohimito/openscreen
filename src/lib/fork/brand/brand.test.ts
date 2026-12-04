import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEmptyDocument } from "@/lib/ai-edition/schema";
import { getEditorSettings, patchEditorSettings } from "@/lib/ai-edition/store/editorSettings";
import { parseStylePresetFile, serializeStylePresetFile } from "@/lib/ai-edition/stylePresets";
import { factoryStylePresetAppearance } from "@/lib/ai-edition/stylePresetsEditor";
import { appendAutoZoomSuggestions } from "@/lib/ai-edition/timeline/apply-auto-zooms";
import { DocumentService } from "../../../../electron/ai-edition/document-service";
import { StylePresetService } from "../../../../electron/ai-edition/style-preset-service";
import rife from "../../../../electron/fork/examples/rife-app-tutorials.json";
import { calculateMp4ExportSettings } from "../../exporter/mp4ExportSettings";
import { brandFromProject, brandPresetPatch } from "./apply";
import { brandNewProjectLegacyEditor } from "./newProject";
import { DEFAULT_BRAND_SETTINGS, exportFromLegacyEditor, parseBrandSettings } from "./settings";

const example = parseStylePresetFile(rife);
const brand = example.brand as NonNullable<typeof example.brand>;

describe("brand section", () => {
	it("round-trips through a preset file, and upstream presets stay without one", () => {
		const text = serializeStylePresetFile(example);
		expect(parseStylePresetFile(JSON.parse(text))).toEqual(example);
		const plain = serializeStylePresetFile({ name: "Plain", appearance: example.appearance });
		expect(parseStylePresetFile(JSON.parse(plain)).brand).toBeUndefined();
	});

	it("fills missing fields, and refuses newer versions and ill-typed values", () => {
		expect(parseBrandSettings({ version: 1 })).toEqual(DEFAULT_BRAND_SETTINGS);
		expect(() => parseBrandSettings({ version: 2 })).toThrow(/version 2/);
		expect(() => parseBrandSettings({ version: 1, export: { fps: 25 } })).toThrow(/fps/);
		expect(() => parseBrandSettings({ version: 1, groups: [] })).toThrow(/nothing/);
		expect(() => parseBrandSettings({ version: 1, zoom: "big" })).toThrow(/zoom/);
	});

	it("exports the example preset at 1440p", () => {
		const out = calculateMp4ExportSettings({
			quality: brand.export.quality,
			sourceWidth: 3024,
			sourceHeight: 1964,
			aspectRatioValue: 16 / 9,
			frameRate: 30,
		});
		expect(out).toMatchObject({ width: 2560, height: 1440 });
	});
});

describe("applying a Brand Preset", () => {
	const base = () => {
		const doc = createEmptyDocument({ projectId: "p", title: "t" });
		return {
			...doc,
			zoomRanges: [{ id: "mine" }],
			annotations: [{ id: "note" }],
		} as unknown as typeof doc;
	};

	it("writes settings only, leaving timeline content alone", () => {
		const before = base();
		const after = patchEditorSettings(before, brandPresetPatch(example));
		expect({ ...after, legacyEditor: null }).toEqual({ ...before, legacyEditor: null });
		const settings = getEditorSettings(after);
		expect(settings.padding).toBe(18);
		expect(settings.webcamLayoutPreset).toBe("no-webcam");
		expect(exportFromLegacyEditor(after.legacyEditor)).toEqual(brand.export);
		expect(brandFromProject(settings, after.legacyEditor)).toEqual(brand);
	});

	it("applies only the chosen groups", () => {
		const patch = brandPresetPatch(example, ["export"]);
		expect(Object.keys(patch).sort()).toEqual(
			["exportFormat", "exportFps", "exportQuality", "gifFrameRate"].sort(),
		);
		const visual = brandPresetPatch(example, ["visual"]);
		expect(visual.wallpaper).toBe(example.appearance.wallpaper);
		expect(visual.cursor).toBeUndefined();
		expect(visual.webcamLayoutPreset).toBeUndefined();
	});

	it("applies an upstream style preset as upstream does", () => {
		const patch = brandPresetPatch({ appearance: factoryStylePresetAppearance() });
		expect(patch.cursor).toBeDefined();
		expect(patch.webcamLayoutPreset).toBeDefined();
		expect(patch.exportQuality).toBeUndefined();
	});

	it("makes auto zooms at the preset's level", () => {
		const doc = patchEditorSettings(
			{
				...createEmptyDocument({ projectId: "p", title: "t" }),
				timeline: {
					...createEmptyDocument({ projectId: "p", title: "t" }).timeline,
					clips: [
						{
							id: "c",
							assetId: "a",
							sourceStartSec: 0,
							sourceEndSec: 10,
							timelineStartSec: 0,
							timelineEndSec: 10,
						},
					],
				},
			} as unknown as ReturnType<typeof createEmptyDocument>,
			brandPresetPatch(example),
		);
		const next = appendAutoZoomSuggestions(doc, [
			{ span: { start: 1000, end: 3000 }, depth: 3, focus: { cx: 0.5, cy: 0.5 } },
		]);
		expect(next.zoomRanges[0]).toMatchObject({ depth: 3, customScale: 1.6 });
	});

	it("starts new projects with the included groups, aspect ratio among them", () => {
		const legacy = brandNewProjectLegacyEditor(example.appearance, brand);
		expect(legacy).toMatchObject({ aspectRatio: "16:9", exportQuality: "qhd", exportFps: 30 });
		const exportOnly = brandNewProjectLegacyEditor(example.appearance, {
			...brand,
			groups: ["export"],
		});
		expect(exportOnly.wallpaper).toBeUndefined();
	});
});

describe("brand preset files on disk", () => {
	let root: string;
	beforeEach(async () => {
		root = await fs.mkdtemp(path.join(os.tmpdir(), "brand-"));
	});
	afterEach(async () => {
		await fs.rm(root, { recursive: true, force: true });
	});
	const service = () => new StylePresetService(path.join(root, "presets"), [rife]);

	it("installs the example once, and not again after it is deleted", async () => {
		const [installed] = await service().list();
		expect(installed.name).toBe("Rife App Tutorials");
		await service().delete(installed.id);
		expect(await service().list()).toEqual([]);
	});

	it("duplicates, exports and imports without overwriting", async () => {
		const presets = service();
		const [first] = await presets.list();
		const copy = await presets.duplicate(first.id);
		expect(copy.name).toBe("Rife App Tutorials 2");
		const file = path.join(root, "shared.openscreenpreset");
		await presets.exportFile(first.id, file);
		const imported = await presets.importFile(file);
		expect(imported.name).toBe("Rife App Tutorials 3");
		expect(imported.brand).toEqual(brand);
	});

	it("refuses damaged files", async () => {
		const file = path.join(root, "bad.openscreenpreset");
		await fs.writeFile(file, "{not json");
		await expect(service().importFile(file)).rejects.toThrow(TypeError);
		const missing = { ...rife, appearance: { ...rife.appearance, wallpaper: "/Users/x/a.png" } };
		await fs.writeFile(file, JSON.stringify(missing));
		await expect(service().importFile(file)).rejects.toThrow(/wallpaper/);
	});

	it("keeps the brand section through rename and an update without one", async () => {
		const presets = service();
		const [first] = await presets.list();
		const renamed = await presets.rename(first.id, "Help Center");
		const updated = await presets.update(renamed.id, factoryStylePresetAppearance());
		expect(updated.brand).toEqual(brand);
	});

	it("gives new projects the default preset, and existing ones never change with it", async () => {
		const presets = service();
		const [first] = await presets.list();
		await presets.setForNewProjects(first.id);
		const documents = new DocumentService(
			path.join(root, "projects"),
			path.join(root, "media"),
			undefined,
			() => presets.newProjectAppearance(),
		);
		const created = await documents.createProject("one");
		expect(getEditorSettings(created).wallpaper).toBe(example.appearance.wallpaper);
		expect(getEditorSettings(created).aspectRatio).toBe("16:9");
		await presets.delete(first.id);
		const reread = await documents.getProject(created.project.id);
		expect(reread.legacyEditor).toEqual(created.legacyEditor);
	});
});
