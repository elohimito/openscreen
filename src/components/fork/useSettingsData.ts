import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useScopedT } from "@/contexts/I18nContext";
import { type ForkState, forkApi } from "@/lib/fork/bridge";

/** The main process' fork settings, kept current. Null outside the app. */
export function useForkState(): ForkState | null {
	const [state, setState] = useState<ForkState | null>(null);
	useEffect(() => {
		const api = forkApi();
		if (!api) return;
		const unsubscribe = api.onStateChanged(setState);
		api
			.getState()
			.then(setState)
			.catch((error) => console.warn("[settings] could not read the settings:", error));
		return unsubscribe;
	}, []);
	return state;
}

/** Runs a change and says so when it fails. */
export function useAttempt(): (change: () => Promise<unknown> | undefined) => void {
	const t = useScopedT("fork");
	return useCallback(
		(change) => {
			Promise.resolve(change()).catch((error) => {
				console.warn("[settings] change failed:", error);
				toast.error(t("settings.saveFailed"));
			});
		},
		[t],
	);
}
