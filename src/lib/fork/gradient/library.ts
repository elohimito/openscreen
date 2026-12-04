// Saved gradients: a small named list in localStorage, which Electron persists in the app's
// userData. Every read validates, so a damaged entry is skipped instead of breaking the pane.

import { z } from "zod";
import { type GradientSpec, gradientToCss, parseGradient } from "./model";

export const GRADIENT_LIBRARY_KEY = "openscreen-custom-gradients";
export const GRADIENT_LIBRARY_VERSION = 1;
export const GRADIENT_NAME_MAX = 60;

export interface SavedGradient {
	id: string;
	name: string;
	css: string;
}

const entrySchema = z.object({
	id: z.string().min(1),
	name: z.string().trim().min(1).max(GRADIENT_NAME_MAX),
	css: z.string().refine((value) => parseGradient(value) !== null),
});

const fileSchema = z.object({
	version: z.literal(GRADIENT_LIBRARY_VERSION),
	gradients: z.array(z.unknown()),
});

export function parseGradientLibrary(text: string | null): SavedGradient[] {
	if (!text) return [];
	try {
		const file = fileSchema.parse(JSON.parse(text));
		return file.gradients.flatMap((entry) => {
			const result = entrySchema.safeParse(entry);
			return result.success ? [result.data] : [];
		});
	} catch {
		return [];
	}
}

export function loadGradients(storage: Pick<Storage, "getItem"> = localStorage): SavedGradient[] {
	return parseGradientLibrary(storage.getItem(GRADIENT_LIBRARY_KEY));
}

export function storeGradients(
	gradients: SavedGradient[],
	storage: Pick<Storage, "setItem"> = localStorage,
): void {
	storage.setItem(
		GRADIENT_LIBRARY_KEY,
		JSON.stringify({ version: GRADIENT_LIBRARY_VERSION, gradients }),
	);
}

function cleanName(name: string, fallback: string): string {
	return name.replace(/\s+/g, " ").trim().slice(0, GRADIENT_NAME_MAX) || fallback;
}

const newId = () => crypto.randomUUID();

export function saveGradient(
	list: SavedGradient[],
	name: string,
	spec: GradientSpec,
	makeId: () => string = newId,
): SavedGradient[] {
	return [
		...list,
		{
			id: makeId(),
			name: cleanName(name, `Gradient ${list.length + 1}`),
			css: gradientToCss(spec),
		},
	];
}

export function updateGradient(
	list: SavedGradient[],
	id: string,
	patch: { name?: string; spec?: GradientSpec },
): SavedGradient[] {
	return list.map((entry) =>
		entry.id === id
			? {
					...entry,
					name: patch.name === undefined ? entry.name : cleanName(patch.name, entry.name),
					css: patch.spec ? gradientToCss(patch.spec) : entry.css,
				}
			: entry,
	);
}

export function duplicateGradient(
	list: SavedGradient[],
	id: string,
	copySuffix: string,
	makeId: () => string = newId,
): SavedGradient[] {
	const index = list.findIndex((entry) => entry.id === id);
	if (index < 0) return list;
	const copy = {
		...list[index],
		id: makeId(),
		name: cleanName(`${list[index].name} ${copySuffix}`, copySuffix),
	};
	return [...list.slice(0, index + 1), copy, ...list.slice(index + 1)];
}

export function deleteGradient(list: SavedGradient[], id: string): SavedGradient[] {
	return list.filter((entry) => entry.id !== id);
}
