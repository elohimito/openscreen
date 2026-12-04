// The sections of the Settings window. Each control reads and writes the store that
// already owns the setting; nothing here keeps a second copy.

import { useCallback, useEffect, useState } from "react";
import { useI18n, useScopedT } from "@/contexts/I18nContext";
import { getAvailableLocales, getLocaleName } from "@/i18n/loader";
import type { ExportFormat, ExportQuality } from "@/lib/exporter";
import { getBrowserPreference, setAppearance } from "@/lib/fork/appearance";
import { type ForkAboutInfo, type ForkState, forkApi } from "@/lib/fork/bridge";
import { APPEARANCE_PREFERENCES, type LifecycleSettings } from "@/lib/fork/preferences";
import { loadUserPreferences, saveUserPreferences } from "@/lib/userPreferences";
import { nativeBridgeClient } from "@/native";
import type { StylePreset } from "@/native/contracts";
import styles from "./SettingsWindow.module.css";
import { Row, Select, Toggle } from "./ui";
import { useAttempt } from "./useSettingsData";

type RecordingPrefs = Awaited<ReturnType<Window["electronAPI"]["getRecordingPrefs"]>>;

export function GeneralSection({ state }: { state: ForkState | null }) {
	const t = useScopedT("fork");
	const { locale, setLocale } = useI18n();
	const attempt = useAttempt();
	const set = (patch: Partial<LifecycleSettings>) => attempt(() => forkApi()?.setLifecycle(patch));
	const mac = state?.platform === "darwin" ? state.lifecycle : null;

	return (
		<>
			<div className={styles.card}>
				<Select
					label={t("settings.general.language")}
					value={locale}
					options={getAvailableLocales().map((code) => ({
						value: code,
						label: getLocaleName(code),
					}))}
					onChange={setLocale}
				/>
				{mac && state ? (
					<>
						<Toggle
							label={t("settings.general.showMenuBarIcon")}
							checked={mac.showMenuBarIcon}
							onChange={(showMenuBarIcon) => set({ showMenuBarIcon })}
						/>
						<Toggle
							label={t("settings.general.showDockIcon")}
							help={t("settings.general.showDockIconHelp")}
							checked={mac.showDockIcon}
							disabled={!mac.showMenuBarIcon}
							onChange={(showDockIcon) => set({ showDockIcon })}
						/>
						<Toggle
							label={t("settings.general.autoHideDockIcon")}
							checked={mac.autoHideDockIcon}
							disabled={!mac.showMenuBarIcon || !mac.showDockIcon}
							onChange={(autoHideDockIcon) => set({ autoHideDockIcon })}
						/>
						<Toggle
							label={t("settings.general.keepRunningOnClose")}
							checked={mac.keepRunningOnClose}
							onChange={(keepRunningOnClose) => set({ keepRunningOnClose })}
						/>
						<Toggle
							label={t("settings.general.launchAtLogin")}
							help={
								!state.loginItemSupported
									? t("settings.general.launchAtLoginUnavailable")
									: state.loginItemPending
										? t("settings.general.launchAtLoginPending")
										: undefined
							}
							checked={mac.launchAtLogin}
							disabled={!state.loginItemSupported}
							onChange={(launchAtLogin) => set({ launchAtLogin })}
						/>
						<Toggle
							label={t("settings.general.launchHidden")}
							checked={mac.launchHidden}
							disabled={!mac.showMenuBarIcon}
							onChange={(launchHidden) => set({ launchHidden })}
						/>
						<Toggle
							label={t("settings.general.openWindowOnDockClick")}
							checked={mac.openWindowOnDockClick}
							disabled={!mac.showMenuBarIcon}
							onChange={(openWindowOnDockClick) => set({ openWindowOnDockClick })}
						/>
					</>
				) : null}
			</div>
			{mac ? (
				<p className={`${styles.help} ${styles.note}`}>{t("settings.general.reachability")}</p>
			) : null}
		</>
	);
}

export function AppearanceSection({ state }: { state: ForkState | null }) {
	const t = useScopedT("fork");
	const attempt = useAttempt();
	const [browser, setBrowser] = useState(getBrowserPreference);
	return (
		<div className={styles.card}>
			<Select
				label={t("settings.appearance.theme")}
				help={t("settings.appearance.help")}
				value={state?.appearance ?? browser}
				options={APPEARANCE_PREFERENCES.map((value) => ({
					value,
					label: t(`settings.appearance.${value}`),
				}))}
				onChange={(value) => {
					const preference = APPEARANCE_PREFERENCES.find((candidate) => candidate === value);
					if (!preference) return;
					setBrowser(preference);
					attempt(() => setAppearance(preference));
				}}
			/>
		</div>
	);
}

export function RecordingSection({ isMac }: { isMac: boolean }) {
	const t = useScopedT("fork");
	const attempt = useAttempt();
	const [prefs, setPrefs] = useState<RecordingPrefs | null>(null);
	const [folder, setFolder] = useState<{ path: string; isDefault: boolean } | null>(null);
	const [folderFailed, setFolderFailed] = useState(false);

	const readFolder = useCallback(
		() => window.electronAPI?.getRecordingsDir?.().then(setFolder),
		[],
	);

	useEffect(() => {
		const unsubscribe = window.electronAPI?.onRecordingPrefsChanged?.(setPrefs);
		attempt(() => window.electronAPI?.getRecordingPrefs?.().then(setPrefs));
		attempt(readFolder);
		return unsubscribe;
	}, [attempt, readFolder]);

	const set = (patch: Partial<RecordingPrefs>) =>
		attempt(() => window.electronAPI?.setRecordingPrefs?.(patch).then(setPrefs));

	const changeFolder = (change: "chooseRecordingsDir" | "resetRecordingsDir") =>
		attempt(async () => {
			const result = await window.electronAPI?.[change]?.();
			setFolderFailed(!!result && !result.success && !("canceled" in result && result.canceled));
			await readFolder();
		});

	if (!prefs) return null;
	return (
		<div className={styles.card}>
			<Toggle
				label={t("settings.recording.systemAudio")}
				checked={prefs.systemAudioEnabled}
				onChange={(systemAudioEnabled) => set({ systemAudioEnabled })}
			/>
			<Toggle
				label={t("settings.recording.editableCursor")}
				checked={prefs.cursorCaptureMode === "editable-overlay"}
				onChange={(editable) =>
					set({ cursorCaptureMode: editable ? "editable-overlay" : "system" })
				}
			/>
			{isMac ? (
				<Toggle
					label={t("settings.recording.hideDesktopIcons")}
					checked={prefs.hideDesktopIcons}
					onChange={(hideDesktopIcons) => set({ hideDesktopIcons })}
				/>
			) : null}
			<Toggle
				label={t("settings.recording.autoZoom")}
				checked={prefs.autoZoomEnabled}
				onChange={(autoZoomEnabled) => set({ autoZoomEnabled })}
			/>
			<Row
				label={t("settings.recording.folder")}
				help={
					<>
						{folder?.path}
						{folderFailed ? (
							<span className={styles.error} role="alert">
								{" "}
								{t("settings.recording.folderFailed")}
							</span>
						) : null}
					</>
				}
			>
				<button
					type="button"
					className={styles.button}
					onClick={() => changeFolder("chooseRecordingsDir")}
				>
					{t("settings.recording.chooseFolder")}
				</button>
				<button
					type="button"
					className={styles.button}
					disabled={folder?.isDefault !== false}
					onClick={() => changeFolder("resetRecordingsDir")}
				>
					{t("settings.recording.resetFolder")}
				</button>
			</Row>
		</div>
	);
}

/** Asking to reveal a preset that does not exist opens the presets folder itself. */
const NO_PRESET_ID = "presets-folder";

export function PresetsSection() {
	const t = useScopedT("fork");
	const attempt = useAttempt();
	const [presets, setPresets] = useState<StylePreset[] | null>(null);
	const [failed, setFailed] = useState(false);

	const load = useCallback(() => {
		nativeBridgeClient.presets
			.list()
			.then((next) => {
				setPresets(next);
				setFailed(false);
			})
			.catch((error) => {
				console.warn("[settings] could not list the presets:", error);
				setFailed(true);
			});
	}, []);

	useEffect(() => {
		load();
		// Presets are made in the editor, and their files can change in Finder.
		window.addEventListener("focus", load);
		return () => window.removeEventListener("focus", load);
	}, [load]);

	if (failed) return <p className={styles.error}>{t("settings.presets.loadFailed")}</p>;
	if (!presets) return null;
	const chosen = presets.find((preset) => preset.forNewProjects);
	return (
		<div className={styles.card}>
			{presets.length === 0 ? (
				<Row label={t("settings.presets.empty")} />
			) : (
				<Select
					label={t("settings.presets.default")}
					value={chosen?.id ?? ""}
					options={[
						{ value: "", label: t("settings.presets.none") },
						...presets.map((preset) => ({ value: preset.id, label: preset.name })),
					]}
					onChange={(id) =>
						attempt(() => nativeBridgeClient.presets.setForNewProjects(id || null).then(load))
					}
				/>
			)}
			<Row label={null}>
				<button
					type="button"
					className={styles.button}
					onClick={() => attempt(() => nativeBridgeClient.presets.reveal(NO_PRESET_ID))}
				>
					{t("settings.presets.reveal")}
				</button>
			</Row>
		</div>
	);
}

export function ExportSection() {
	const t = useScopedT("fork");
	const [prefs, setPrefs] = useState(loadUserPreferences);
	const set = (patch: { exportFormat?: ExportFormat; exportQuality?: ExportQuality }) => {
		saveUserPreferences(patch);
		setPrefs(loadUserPreferences());
	};
	return (
		<>
			<div className={styles.card}>
				<Select
					label={t("settings.export.format")}
					value={prefs.exportFormat}
					options={[
						{ value: "mp4", label: "MP4" },
						{ value: "gif", label: "GIF" },
					]}
					onChange={(value) => set({ exportFormat: value as ExportFormat })}
				/>
				<Select
					label={t("settings.export.quality")}
					value={prefs.exportQuality}
					options={[
						{ value: "medium", label: t("settings.export.qualityMedium") },
						{ value: "good", label: t("settings.export.qualityGood") },
						{ value: "qhd", label: "1440p" },
						{ value: "source", label: t("settings.export.qualitySource") },
					]}
					onChange={(value) => set({ exportQuality: value as ExportQuality })}
				/>
			</div>
			<p className={`${styles.help} ${styles.note}`}>{t("settings.export.help")}</p>
		</>
	);
}

export function AdvancedSection({ isMac }: { isMac: boolean }) {
	const t = useScopedT("fork");
	const attempt = useAttempt();
	const actions = [
		{
			label: t("settings.advanced.openRecordings"),
			run: () => forkApi()?.openRecordingsFolder(),
		},
		{
			label: t("settings.advanced.saveDiagnostics"),
			run: () => window.electronAPI?.saveDiagnostics?.(),
		},
		...(isMac
			? [{ label: t("settings.advanced.permissions"), run: () => forkApi()?.showPermissions() }]
			: []),
	];
	return (
		<div className={styles.card}>
			{actions.map((action) => (
				<Row key={action.label} label={null}>
					<button type="button" className={styles.button} onClick={() => attempt(action.run)}>
						{action.label}
					</button>
				</Row>
			))}
		</div>
	);
}

export function AboutSection() {
	const t = useScopedT("fork");
	const attempt = useAttempt();
	const [about, setAbout] = useState<ForkAboutInfo | null>(null);
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		attempt(() => forkApi()?.getAbout().then(setAbout));
	}, [attempt]);

	if (!about) return null;
	const rows = [
		[t("settings.about.version"), about.version],
		[
			t("settings.about.build"),
			about.packaged ? t("settings.about.packaged") : t("settings.about.development"),
		],
		[
			t("settings.about.system"),
			`${about.platform === "darwin" ? "macOS" : about.platform} ${about.osVersion} (${about.arch})`,
		],
		[
			t("settings.about.runtime"),
			`Electron ${about.electron}, Chromium ${about.chrome}, Node ${about.node}`,
		],
	];
	return (
		<>
			<div className={styles.card}>
				{rows.map(([label, value]) => (
					<Row key={label} label={label} help={value} />
				))}
			</div>
			<p className={styles.note}>
				<button
					type="button"
					className={styles.button}
					onClick={() =>
						attempt(async () => {
							const text = rows.map(([label, value]) => `${label}: ${value}`).join("\n");
							await window.electronAPI?.copyToClipboard?.(text);
							setCopied(true);
						})
					}
				>
					{copied ? t("settings.about.copied") : t("settings.about.copy")}
				</button>
			</p>
		</>
	);
}
