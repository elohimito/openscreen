/** Keeps a popup document this renderer draws into in the same theme as its own. */
export function mirrorThemeInto(target: Document): () => void {
	const source = document.documentElement;
	const copy = () => {
		target.documentElement.className = source.className;
		const theme = source.getAttribute("data-theme");
		if (theme) target.documentElement.setAttribute("data-theme", theme);
		else target.documentElement.removeAttribute("data-theme");
	};
	copy();
	const observer = new MutationObserver(copy);
	observer.observe(source, { attributes: true, attributeFilter: ["class", "data-theme"] });
	return () => observer.disconnect();
}
