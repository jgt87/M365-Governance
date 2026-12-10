import { describe, expect, it } from "vitest";
import { navigates, trackModality } from "./modality";

const key = (key: string, mods: Partial<{ altKey: boolean; ctrlKey: boolean; metaKey: boolean }> = {}) =>
  ({ key, altKey: false, ctrlKey: false, metaKey: false, ...mods });

describe("navigates", () => {
  it("counts the keys that move focus", () => {
    for (const k of ["Tab", "ArrowDown", "Home", "End", "PageUp", "F6"]) expect(navigates(key(k))).toBe(true);
  });
  it("leaves out modifiers, shortcuts and Escape, which a browser shows the ring for", () => {
    for (const k of ["Shift", "Control", "k", "Escape", "Enter", " "]) expect(navigates(key(k))).toBe(false);
  });
  it("leaves the browser's own keys out", () => {
    expect(navigates(key("Tab", { ctrlKey: true }))).toBe(false);
    expect(navigates(key("ArrowLeft", { altKey: true }))).toBe(false);
  });
});

describe("trackModality", () => {
  // A stand-in document: the tracker only needs the root's dataset and capture listeners.
  const fakeDoc = () => {
    const on: Record<string, (e: unknown) => void> = {};
    const doc = {
      documentElement: { dataset: {} as DOMStringMap },
      addEventListener: (type: string, fn: (e: unknown) => void, opts: AddEventListenerOptions) => {
        expect(opts.capture).toBe(true);
        on[type] = fn;
      },
    };
    return { doc, on };
  };

  it("starts as pointer, so a focus set at load shows no ring", () => {
    const { doc } = fakeDoc();
    trackModality(doc as unknown as Document);
    expect(doc.documentElement.dataset.modality).toBe("pointer");
  });
  it("turns keyboard on a navigation key only, and back to pointer on a press", () => {
    const { doc, on } = fakeDoc();
    trackModality(doc as unknown as Document);
    on.keydown(key("Shift"));
    expect(doc.documentElement.dataset.modality).toBe("pointer");
    on.keydown(key("Tab"));
    expect(doc.documentElement.dataset.modality).toBe("keyboard");
    on.pointerdown({});
    expect(doc.documentElement.dataset.modality).toBe("pointer");
  });
});
