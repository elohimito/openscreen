// The contract between electron/fork/ and the renderer, exposed as `window.openscreenFork`.
// Kept apart from `electronAPI` so the fork's surface does not edit upstream's.

import type { ShortcutBinding } from "../shortcuts";
import type { GlobalTarget, ShortcutRejection } from "./globalShortcutRules";
import type {
	AppearancePreference,
	GlobalAction,
	GlobalShortcutSettings,
	LifecycleSettings,
} from "./preferences";
import type { RecorderCommand, RecorderStatus } from "./recorder";

export const FORK_CHANNELS = {
	getState: "fork:get-state",
	stateChanged: "fork:state-changed",
	setAppearance: "fork:set-appearance",
	migrateAppearance: "fork:migrate-appearance",
	setLifecycle: "fork:set-lifecycle",
	setGlobalShortcut: "fork:set-global-shortcut",
	suspendShortcuts: "fork:suspend-shortcuts",
	openSettings: "fork:open-settings",
	about: "fork:about",
	showPermissions: "fork:show-permissions",
	openRecordingsFolder: "fork:open-recordings-folder",
	recorderReady: "fork:recorder-ready",
	recorderStatus: "fork:recorder-status",
	recorderCommand: "fork:recorder-command",
	takePendingProject: "fork:take-pending-project",
	openProject: "fork:open-project",
} as const;

export type ShortcutRegistration = "unset" | "registered" | "failed";

export interface ForkState {
	platform: string;
	appearance: AppearancePreference;
	lifecycle: LifecycleSettings;
	globalShortcuts: GlobalShortcutSettings;
	registrations: Record<GlobalAction, ShortcutRegistration>;
	globalShortcutsAvailable: boolean;
	/** False in a dev run, where a login item would point at the bare Electron binary. */
	loginItemSupported: boolean;
	/** Launch at login was asked for and the system does not report the login item. */
	loginItemPending: boolean;
}

export type SetShortcutResult =
	| { ok: true }
	| { ok: false; error: ShortcutRejection | { reason: "registration-failed" } };

export interface ForkAboutInfo {
	version: string;
	packaged: boolean;
	platform: string;
	arch: string;
	osVersion: string;
	electron: string;
	chrome: string;
	node: string;
}

export interface OpenscreenForkApi {
	getState(): Promise<ForkState>;
	onStateChanged(callback: (state: ForkState) => void): () => void;
	setAppearance(preference: AppearancePreference): Promise<ForkState>;
	/** Takes over the theme upstream kept in localStorage, if none is stored yet. */
	migrateAppearance(preference: AppearancePreference): Promise<ForkState>;
	setLifecycle(patch: Partial<LifecycleSettings>): Promise<ForkState>;
	setGlobalShortcut(
		target: GlobalAction,
		binding: ShortcutBinding | null,
	): Promise<SetShortcutResult>;
	/** While a shortcut is being captured, so the current ones neither fire nor swallow it. */
	suspendShortcuts(suspended: boolean): Promise<void>;
	openSettings(): Promise<void>;
	getAbout(): Promise<ForkAboutInfo>;
	showPermissions(): Promise<void>;
	openRecordingsFolder(): Promise<void>;
	recorderReady(): void;
	reportRecorderStatus(status: RecorderStatus): void;
	onRecorderCommand(callback: (command: RecorderCommand) => void): () => void;
	takePendingProject(): Promise<string | null>;
	onOpenProject(callback: (projectId: string) => void): () => void;
}

export type { GlobalTarget };

export function forkApi(): OpenscreenForkApi | undefined {
	if (typeof window === "undefined") return undefined;
	return (window as Window & { openscreenFork?: OpenscreenForkApi }).openscreenFork;
}
