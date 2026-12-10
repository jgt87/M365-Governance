// The focus ring is for keyboard navigation. `:focus-visible` alone does not hold that: after a
// click a browser turns the ring on for any key (Shift or Control alone, a shortcut, Escape) and
// for a focus a script sets at load. So the last input is recorded on <html data-modality>, and
// the style sheet hides the ring while it is "pointer" (tokens.css). Text fields keep their ring.

const NAV_KEYS = new Set(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Home", "End", "PageUp", "PageDown", "F6"]);

type KeyLike = Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey">;

/** A key press that moves focus or the active item; Alt + arrow, Ctrl + Tab and meta keys belong to the browser. */
export function navigates(e: KeyLike): boolean {
  return NAV_KEYS.has(e.key) && !e.altKey && !e.metaKey && !(e.ctrlKey && e.key === "Tab");
}

/** Records the last input on the root element; call once at start-up. */
export function trackModality(doc: Document = document): void {
  const root = doc.documentElement;
  root.dataset.modality = "pointer"; // nothing pressed yet: a focus set at load shows no ring
  doc.addEventListener("keydown", (e) => { if (navigates(e)) root.dataset.modality = "keyboard"; }, { capture: true });
  doc.addEventListener("pointerdown", () => { root.dataset.modality = "pointer"; }, { capture: true });
}
