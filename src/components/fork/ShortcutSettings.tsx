import { useCallback, useEffect, useState } from "react";
import { useScopedT } from "@/contexts/I18nContext";
import { useShortcuts } from "@/contexts/ShortcutsContext";
import { type ForkState, forkApi } from "@/lib/fork/bridge";
import {
	bindingFromKeyEvent,
	checkGlobalShortcut,
	type GlobalTarget,
	type ShortcutRejection,
} from "@/lib/fork/globalShortcutRules";
import { GLOBAL_ACTIONS } from "@/lib/fork/preferences";
import { formatBinding, type ShortcutBinding } from "@/lib/shortcuts";
import styles from "./SettingsWindow.module.css";
import { Row } from "./ui";

type Failure = ShortcutRejection | { reason: "registration-failed" } | { reason: "control-key" };

const TARGETS: readonly GlobalTarget[] = [...GLOBAL_ACTIONS, "showMainWindow"];

export function ShortcutSettings({ state }: { state: ForkState }) {
	const t = useScopedT("fork");
	const tShortcuts = useScopedT("shortcuts");
	const { shortcuts, setShortcuts, persistShortcuts, openAppAvailable, openConfig } =
		useShortcuts();
	const [capturing, setCapturing] = useState<GlobalTarget | null>(null);
	const [failure, setFailure] = useState<{ target: GlobalTarget; error: Failure } | null>(null);
	const isMac = state.platform === "darwin";

	const describe = (error: Failure): string => {
		switch (error.reason) {
			case "needs-modifier":
				return t("settings.shortcuts.errors.needsModifier");
			case "reserved-system":
				return t("settings.shortcuts.errors.reservedSystem");
			case "reserved-app":
				return t("settings.shortcuts.errors.reservedApp");
			case "conflict-global":
				return t("settings.shortcuts.errors.conflictGlobal", {
					action: t(`settings.shortcuts.actions.${error.action}`),
				});
			case "conflict-in-app":
				return t("settings.shortcuts.errors.conflictInApp", {
					action: tShortcuts(`actions.${error.action}`),
				});
			case "registration-failed":
				return t("settings.shortcuts.errors.registrationFailed");
			case "control-key":
				return t("settings.shortcuts.errors.controlKey");
		}
	};

	/** Show Main Window is upstream's Open App shortcut, saved the way its own dialog does. */
	const saveOpenApp = useCallback(
		async (binding: ShortcutBinding): Promise<Failure | null> => {
			const rejection = checkGlobalShortcut(binding, "showMainWindow", {
				globals: state.globalShortcuts,
				appShortcuts: shortcuts,
				isMac,
			});
			if (rejection) return rejection;
			const next = { ...shortcuts, openApp: binding };
			if (await persistShortcuts(next)) {
				setShortcuts(next);
				return null;
			}
			await persistShortcuts(shortcuts);
			return { reason: "registration-failed" };
		},
		[isMac, persistShortcuts, setShortcuts, shortcuts, state.globalShortcuts],
	);

	const save = useCallback(
		async (target: GlobalTarget, binding: ShortcutBinding | null) => {
			let error: Failure | null = null;
			try {
				if (target === "showMainWindow") {
					if (binding) error = await saveOpenApp(binding);
				} else {
					const result = await forkApi()?.setGlobalShortcut(target, binding);
					if (result && !result.ok) error = result.error;
				}
			} catch (cause) {
				console.warn("[settings] could not save the shortcut:", cause);
				error = { reason: "registration-failed" };
			}
			setFailure(error ? { target, error } : null);
		},
		[saveOpenApp],
	);

	useEffect(() => {
		if (!capturing) return;
		const api = forkApi();
		// The current shortcuts must neither fire nor swallow the keys being captured.
		void api?.suspendShortcuts(true);
		const onKeyDown = (event: KeyboardEvent) => {
			event.preventDefault();
			event.stopPropagation();
			if (event.key === "Escape" && !event.metaKey && !event.altKey) {
				setCapturing(null);
				return;
			}
			const binding = bindingFromKeyEvent(event);
			if (!binding) return;
			setCapturing(null);
			if (isMac && event.ctrlKey && !event.metaKey) {
				setFailure({ target: capturing, error: { reason: "control-key" } });
				return;
			}
			void save(capturing, binding);
		};
		const cancel = () => setCapturing(null);
		window.addEventListener("keydown", onKeyDown, true);
		window.addEventListener("blur", cancel);
		return () => {
			window.removeEventListener("keydown", onKeyDown, true);
			window.removeEventListener("blur", cancel);
			void api?.suspendShortcuts(false);
		};
	}, [capturing, isMac, save]);

	return (
		<>
			<h2 className={styles.subheading}>{t("settings.shortcuts.global")}</h2>
			<p className={styles.help}>
				{state.globalShortcutsAvailable
					? t("settings.shortcuts.globalHelp")
					: t("settings.shortcuts.unavailable")}
			</p>
			<div className={styles.card}>
				{TARGETS.map((target) => {
					const isOpenApp = target === "showMainWindow";
					if (isOpenApp && !openAppAvailable) return null;
					const binding = isOpenApp ? shortcuts.openApp : state.globalShortcuts[target];
					const inactive = !isOpenApp && state.registrations[target] === "failed";
					const label = t(`settings.shortcuts.actions.${target}`);
					const error = failure?.target === target ? describe(failure.error) : null;
					return (
						<Row
							key={target}
							label={label}
							help={
								error || inactive ? (
									<span className={styles.error} role="alert">
										{error ?? t("settings.shortcuts.notRegistered")}
									</span>
								) : undefined
							}
						>
							<button
								type="button"
								className={`${styles.button} ${styles.capture}`}
								aria-label={label}
								disabled={!state.globalShortcutsAvailable}
								onClick={() => {
									setFailure(null);
									setCapturing(target);
								}}
							>
								{capturing === target
									? t("settings.shortcuts.capture")
									: binding
										? formatBinding(binding, isMac)
										: t("settings.shortcuts.notSet")}
							</button>
							{isOpenApp ? null : (
								<button
									type="button"
									className={styles.button}
									disabled={!binding}
									onClick={() => void save(target, null)}
								>
									{t("settings.shortcuts.clear")}
								</button>
							)}
						</Row>
					);
				})}
			</div>
			<h2 className={styles.subheading}>{t("settings.shortcuts.inApp")}</h2>
			<button type="button" className={styles.button} onClick={openConfig}>
				{t("settings.shortcuts.editInApp")}
			</button>
		</>
	);
}
