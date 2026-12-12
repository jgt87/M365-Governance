// Geometry of the Settings window: where it sits and how large it is, kept inside the browser
// window. The window is dragged by its title bar and made taller or shorter by its bottom grip or the
// Up and Down keys on that grip; this browser keeps the last place and size. Pure functions, tested in
// settingsWindow.test.ts.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Viewport {
  w: number;
  h: number;
}

/** Space kept free between the window and the edge of the browser window. */
export const EDGE = 12;
export const MIN_W = 480;
export const MIN_H = 320;
const DEFAULT_W = 760;
const DEFAULT_H = 540;
/** Below this width the window fills the screen: no drag, no resize. */
export const NARROW = 640;
/** Up and Down on the grip change the height by this much; with Shift by four times this. */
export const KEY_STEP = 16;

export const isNarrow = (v: Viewport): boolean => v.w < NARROW;

const clampTo = (n: number, lo: number, hi: number) => Math.min(Math.max(n, lo), Math.max(lo, hi));

/** The rect made to fit: no smaller than the minimum (or the screen), never past an edge. */
export function fit(r: Rect, v: Viewport): Rect {
  const maxW = v.w - 2 * EDGE;
  const maxH = v.h - 2 * EDGE;
  const w = Math.round(clampTo(r.w, Math.min(MIN_W, maxW), maxW));
  const h = Math.round(clampTo(r.h, Math.min(MIN_H, maxH), maxH));
  return { x: Math.round(clampTo(r.x, EDGE, v.w - EDGE - w)), y: Math.round(clampTo(r.y, EDGE, v.h - EDGE - h)), w, h };
}

/** The first place: the default size, centred, a little above the middle. */
export function initialRect(v: Viewport): Rect {
  const w = Math.min(DEFAULT_W, v.w - 2 * EDGE);
  const h = Math.min(DEFAULT_H, v.h - 2 * EDGE);
  return fit({ x: (v.w - w) / 2, y: Math.max(EDGE, (v.h - h) * 0.4), w, h }, v);
}

/** The rect moved by a drag of the title bar. */
export const moved = (start: Rect, dx: number, dy: number, v: Viewport): Rect => fit({ ...start, x: start.x + dx, y: start.y + dy }, v);

/** The rect resized from its bottom-right corner; the top-left corner stays. */
export function resized(start: Rect, dw: number, dh: number, v: Viewport): Rect {
  const w = clampTo(start.w + dw, Math.min(MIN_W, v.w - 2 * EDGE), v.w - EDGE - start.x);
  const h = clampTo(start.h + dh, Math.min(MIN_H, v.h - 2 * EDGE), v.h - EDGE - start.y);
  return fit({ ...start, w, h }, v);
}

/** The rect made taller or shorter by a drag of the bottom grip; the width and the top stay. */
export const resizedHeight = (start: Rect, _dx: number, dy: number, v: Viewport): Rect => resized(start, 0, dy, v);

/** The size change for Up or Down on the bottom grip, or null for another key. */
export function keyResize(key: string, shift: boolean): { dw: number; dh: number } | null {
  const step = shift ? KEY_STEP * 4 : KEY_STEP;
  const table: Record<string, { dw: number; dh: number }> = {
    ArrowDown: { dw: 0, dh: step },
    ArrowUp: { dw: 0, dh: -step },
  };
  return table[key] ?? null;
}

const STORE_KEY = "m365gov.settingsWindow";

/** The place this browser kept, checked field by field; null when there is none or it is not valid. */
export function parseStored(text: string | null): Rect | null {
  if (!text) return null;
  try {
    const o = JSON.parse(text) as Record<string, unknown>;
    const n = (k: string) => (typeof o[k] === "number" && Number.isFinite(o[k]) ? (o[k] as number) : null);
    const [x, y, w, h] = [n("x"), n("y"), n("w"), n("h")];
    return x !== null && y !== null && w !== null && h !== null ? { x, y, w, h } : null;
  } catch {
    return null;
  }
}

export function storedRect(): Rect | null {
  try {
    return parseStored(localStorage.getItem(STORE_KEY));
  } catch {
    return null;
  }
}

export function persistRect(r: Rect): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(r));
  } catch {
    // Private mode or storage off: the window opens at its default place next time.
  }
}
