// Appearance settings: the colour mode (follow the computer, light or dark) and the palette (blue,
// the default, or grey). Both live on <html> (data-theme, data-palette) and in the browser's storage;
// public/theme-init.js applies them before the first paint, with the same keys.

export const MODES = ["system", "light", "dark"] as const;
export type Mode = (typeof MODES)[number];
export const PALETTES = ["blue", "grey"] as const;
export type Palette = (typeof PALETTES)[number];

/** The kit ThemeToggle's key: "light" or "dark"; none = follow the computer. */
export const MODE_KEY = "kit-theme";
export const PALETTE_KEY = "m365gov-palette";

export const MODE_WORD: Record<Mode, string> = { system: "System", light: "Light", dark: "Dark" };
export const PALETTE_WORD: Record<Palette, string> = { blue: "Blue", grey: "Grey" };

/** A stored mode: anything but "light" or "dark" follows the computer. */
export const modeOf = (stored: string | null): Mode => (stored === "light" || stored === "dark" ? stored : "system");
/** A stored palette: anything but "grey" is the default blue. */
export const paletteOf = (stored: string | null): Palette => (stored === "grey" ? "grey" : "blue");

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null; // blocked storage: the defaults
  }
}

/** Keeps a value, or removes the key for the default; a blocked storage keeps nothing. */
function keep(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* not kept: private window or blocked storage */
  }
}

export const storedMode = (): Mode => modeOf(read(MODE_KEY));
export const storedPalette = (): Palette => paletteOf(read(PALETTE_KEY));

/** Sets an attribute on <html> with all transitions off for two frames, so every surface changes at once. */
function setRoot(attr: string, value: string | null): void {
  const html = document.documentElement;
  html.setAttribute("data-kit-theme-switching", "");
  requestAnimationFrame(() => requestAnimationFrame(() => html.removeAttribute("data-kit-theme-switching")));
  if (value === null) html.removeAttribute(attr);
  else html.setAttribute(attr, value);
  // Charts and canvas code read their colours again on kit:theme (kit ThemeToggle sends the same).
  document.dispatchEvent(new CustomEvent("kit:theme"));
}

export function applyMode(mode: Mode): void {
  const value = mode === "system" ? null : mode;
  setRoot("data-theme", value);
  keep(MODE_KEY, value);
}

export function applyPalette(palette: Palette): void {
  const value = palette === "blue" ? null : palette;
  setRoot("data-palette", value);
  keep(PALETTE_KEY, value);
}
