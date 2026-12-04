// Main-process strings of the `fork` namespace (the menu bar and its dialogs). Its own
// table, so upstream's electron/i18n.ts stays untouched.

import ar from "../../src/i18n/locales/ar/fork.json";
import cs from "../../src/i18n/locales/cs/fork.json";
import de from "../../src/i18n/locales/de/fork.json";
import en from "../../src/i18n/locales/en/fork.json";
import es from "../../src/i18n/locales/es/fork.json";
import fa from "../../src/i18n/locales/fa/fork.json";
import fr from "../../src/i18n/locales/fr/fork.json";
import it from "../../src/i18n/locales/it/fork.json";
import jaJP from "../../src/i18n/locales/ja-JP/fork.json";
import koKR from "../../src/i18n/locales/ko-KR/fork.json";
import nl from "../../src/i18n/locales/nl/fork.json";
import pl from "../../src/i18n/locales/pl/fork.json";
import ptBR from "../../src/i18n/locales/pt-BR/fork.json";
import ru from "../../src/i18n/locales/ru/fork.json";
import tr from "../../src/i18n/locales/tr/fork.json";
import vi from "../../src/i18n/locales/vi/fork.json";
import zhCN from "../../src/i18n/locales/zh-CN/fork.json";
import zhTW from "../../src/i18n/locales/zh-TW/fork.json";
import { getMainLocale } from "../i18n";

const messages: Record<string, unknown> = {
	ar,
	cs,
	de,
	en,
	es,
	fa,
	fr,
	it,
	"ja-JP": jaJP,
	"ko-KR": koKR,
	nl,
	pl,
	"pt-BR": ptBR,
	ru,
	tr,
	vi,
	"zh-CN": zhCN,
	"zh-TW": zhTW,
};

function lookup(tree: unknown, key: string): string | undefined {
	let node = tree;
	for (const part of key.split(".")) {
		node = (node as Record<string, unknown> | undefined)?.[part];
	}
	return typeof node === "string" ? node : undefined;
}

export function forkT(key: string, vars?: Record<string, string>): string {
	const text = lookup(messages[getMainLocale()], key) ?? lookup(en, key) ?? key;
	return text.replace(/\{\{(\w+)\}\}/g, (whole, name: string) => vars?.[name] ?? whole);
}
