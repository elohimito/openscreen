// The app's Settings window (windowType=settings).

import { lazy, Suspense, useEffect, useState } from "react";
import { useScopedT } from "@/contexts/I18nContext";
import { ShortcutsProvider } from "@/contexts/ShortcutsContext";
import styles from "./SettingsWindow.module.css";
import { ShortcutSettings } from "./ShortcutSettings";
import {
	AboutSection,
	AdvancedSection,
	AppearanceSection,
	ExportSection,
	GeneralSection,
	PresetsSection,
	RecordingSection,
} from "./sections";
import { useForkState } from "./useSettingsData";

// Upstream's own dialog for the in-app shortcuts.
const ShortcutsConfigDialog = lazy(() =>
	import("@/components/video-editor/ShortcutsConfigDialog").then((module) => ({
		default: module.ShortcutsConfigDialog,
	})),
);

export const SETTINGS_SECTIONS = [
	"general",
	"appearance",
	"recording",
	"shortcuts",
	"presets",
	"export",
	"advanced",
	"about",
] as const;
type Section = (typeof SETTINGS_SECTIONS)[number];

export function SettingsWindow() {
	const t = useScopedT("fork");
	const state = useForkState();
	const [section, setSection] = useState<Section>("general");
	const isMac = state?.platform === "darwin";

	const title = t("settings.title");
	useEffect(() => {
		document.title = title;
	}, [title]);

	return (
		<ShortcutsProvider>
			<div className={styles.window}>
				<nav className={styles.nav} aria-label={title}>
					{SETTINGS_SECTIONS.map((id) => (
						<button
							key={id}
							type="button"
							className={styles.navItem}
							aria-current={id === section ? "page" : undefined}
							onClick={() => setSection(id)}
						>
							{t(`settings.sections.${id}`)}
						</button>
					))}
				</nav>
				<main className={styles.content}>
					<h1 className={styles.heading}>{t(`settings.sections.${section}`)}</h1>
					{section === "general" ? <GeneralSection state={state} /> : null}
					{section === "appearance" ? <AppearanceSection state={state} /> : null}
					{section === "recording" ? <RecordingSection isMac={isMac} /> : null}
					{section === "shortcuts" && state ? <ShortcutSettings state={state} /> : null}
					{section === "presets" ? <PresetsSection /> : null}
					{section === "export" ? <ExportSection /> : null}
					{section === "advanced" ? <AdvancedSection isMac={isMac} /> : null}
					{section === "about" ? <AboutSection /> : null}
				</main>
			</div>
			<Suspense fallback={null}>
				<ShortcutsConfigDialog />
			</Suspense>
		</ShortcutsProvider>
	);
}
