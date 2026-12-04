import { beforeEach, describe, expect, it, vi } from "vitest";
import { IDLE_RECORDER_STATUS, type RecorderStatus } from "../../src/lib/fork/recorder";
import { ForkActions, type ForkHost, type ForkServices } from "./menuBarActions";

vi.mock("electron", () => ({
	app: { focus: vi.fn(), quit: vi.fn() },
	screen: { getPrimaryDisplay: () => ({ id: 7 }), getAllDisplays: () => [] },
	shell: { showItemInFolder: vi.fn() },
}));
vi.mock("./i18n", () => ({ forkT: (key: string) => key }));

function setup(options: { editor?: boolean; unsaved?: boolean; status?: RecorderStatus } = {}) {
	const send = vi.fn();
	const win = {
		isDestroyed: () => false,
		isMinimized: () => false,
		restore: vi.fn(),
		show: vi.fn(),
		focus: vi.fn(),
		webContents: { send },
	};
	const host = {
		productName: "OpenScreen",
		getMainWindow: () => win,
		isEditorWindow: () => options.editor === true,
		showMainWindow: vi.fn(),
		openEditor: vi.fn(),
		hasUnsavedChanges: () => options.unsaved === true,
		showMessageBox: vi.fn(async () => ({ response: 0 })),
		trayItems: () => [],
	} as unknown as ForkHost;
	const services = {
		switchToHud: vi.fn(),
		systemPickerOwnsSources: () => false,
		selectScreen: vi.fn(async () => true),
	} as unknown as ForkServices;
	const dispatch = vi.fn();
	const actions = new ForkActions({
		host,
		services: () => services,
		status: () => options.status ?? IDLE_RECORDER_STATUS,
		dispatch,
		openSettings: vi.fn(),
	});
	return { actions, host, services, dispatch, send };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const recording = { ...IDLE_RECORDER_STATUS, recording: true, canPause: true };

describe("menu bar actions", () => {
	beforeEach(() => vi.clearAllMocks());

	it("records the primary screen through the HUD", async () => {
		const { actions, services, dispatch } = setup();
		actions.recordScreen(null);
		await settle();
		expect(services.selectScreen).toHaveBeenCalledWith("7");
		expect(dispatch).toHaveBeenCalledWith("start");
	});

	it("never closes an editor with unsaved work", async () => {
		const { actions, services, dispatch } = setup({ editor: true, unsaved: true });
		actions.startRecording();
		await settle();
		expect(services.switchToHud).not.toHaveBeenCalled();
		expect(dispatch).not.toHaveBeenCalled();
	});

	it("leaves a saved editor only after asking", async () => {
		const { actions, host, services, dispatch } = setup({ editor: true });
		actions.startRecording();
		await settle();
		expect(host.showMessageBox).toHaveBeenCalled();
		expect(services.switchToHud).toHaveBeenCalled();
		expect(dispatch).toHaveBeenCalledWith("start");
	});

	it("does not disturb a running take", async () => {
		const { actions, host, dispatch } = setup({ status: recording });
		actions.startRecording();
		actions.openProject("p1");
		await settle();
		expect(dispatch).not.toHaveBeenCalled();
		expect(host.openEditor).not.toHaveBeenCalled();
	});

	it("stops a take through the tray's existing channel", () => {
		const { actions, send } = setup({ status: recording });
		actions.stopRecording();
		expect(send).toHaveBeenCalledWith("stop-recording-from-tray");
	});

	it("hands a picked project to the editor it opens, once", async () => {
		const { actions, host } = setup();
		actions.openProject("p1");
		await settle();
		expect(host.openEditor).toHaveBeenCalled();
		expect(actions.takePendingProject()).toBe("p1");
		expect(actions.takePendingProject()).toBeNull();
	});
});
