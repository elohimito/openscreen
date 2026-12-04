// `window.openscreenFork`: see src/lib/fork/bridge.ts for the contract. Every channel is
// fixed here; the renderer gets no raw ipcRenderer.

import { contextBridge, ipcRenderer } from "electron";
import { FORK_CHANNELS, type OpenscreenForkApi } from "../../src/lib/fork/bridge";

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
	const listener = (_event: unknown, payload: T) => callback(payload);
	ipcRenderer.on(channel, listener);
	return () => ipcRenderer.removeListener(channel, listener);
}

export function exposeForkApi(): void {
	const api: OpenscreenForkApi = {
		getState: () => ipcRenderer.invoke(FORK_CHANNELS.getState),
		onStateChanged: (callback) => subscribe(FORK_CHANNELS.stateChanged, callback),
		setAppearance: (preference) => ipcRenderer.invoke(FORK_CHANNELS.setAppearance, preference),
		migrateAppearance: (preference) =>
			ipcRenderer.invoke(FORK_CHANNELS.migrateAppearance, preference),
		setLifecycle: (patch) => ipcRenderer.invoke(FORK_CHANNELS.setLifecycle, patch),
		setGlobalShortcut: (target, binding) =>
			ipcRenderer.invoke(FORK_CHANNELS.setGlobalShortcut, target, binding),
		suspendShortcuts: (suspended) => ipcRenderer.invoke(FORK_CHANNELS.suspendShortcuts, suspended),
		openSettings: () => ipcRenderer.invoke(FORK_CHANNELS.openSettings),
		getAbout: () => ipcRenderer.invoke(FORK_CHANNELS.about),
		showPermissions: () => ipcRenderer.invoke(FORK_CHANNELS.showPermissions),
		openRecordingsFolder: () => ipcRenderer.invoke(FORK_CHANNELS.openRecordingsFolder),
		recorderReady: () => ipcRenderer.send(FORK_CHANNELS.recorderReady),
		reportRecorderStatus: (status) => ipcRenderer.send(FORK_CHANNELS.recorderStatus, status),
		onRecorderCommand: (callback) => subscribe(FORK_CHANNELS.recorderCommand, callback),
		takePendingProject: () => ipcRenderer.invoke(FORK_CHANNELS.takePendingProject),
		onOpenProject: (callback) => subscribe(FORK_CHANNELS.openProject, callback),
	};
	contextBridge.exposeInMainWorld("openscreenFork", api);
}
