import { describe, expect, it } from "vitest";
import { EDGE, fit, initialRect, isNarrow, keyResize, KEY_STEP, MIN_H, MIN_W, moved, parseStored, resized, resizedHeight } from "./settingsWindow";

const DESK = { w: 1440, h: 900 };

describe("settings window geometry", () => {
  it("opens centred at the default size, inside the window", () => {
    const r = initialRect(DESK);
    expect(r.w).toBe(760);
    expect(r.x).toBe((1440 - 760) / 2);
    expect(r.y).toBeGreaterThanOrEqual(EDGE);
    const small = initialRect({ w: 500, h: 400 });
    expect(small.w).toBe(500 - 2 * EDGE);
    expect(small.h).toBe(400 - 2 * EDGE);
  });

  it("never moves past an edge", () => {
    const r = initialRect(DESK);
    expect(moved(r, -5000, -5000, DESK)).toMatchObject({ x: EDGE, y: EDGE });
    const far = moved(r, 5000, 5000, DESK);
    expect(far.x + far.w).toBe(DESK.w - EDGE);
    expect(far.y + far.h).toBe(DESK.h - EDGE);
  });

  it("resizes from the corner between the minimum and the edge", () => {
    const r = initialRect(DESK);
    expect(resized(r, -5000, -5000, DESK)).toMatchObject({ x: r.x, y: r.y, w: MIN_W, h: MIN_H });
    const big = resized(r, 5000, 5000, DESK);
    expect(big.x + big.w).toBe(DESK.w - EDGE);
    expect(big.y + big.h).toBe(DESK.h - EDGE);
  });

  it("fits a kept place into a smaller window", () => {
    expect(fit({ x: 1200, y: 800, w: 900, h: 700 }, { w: 1024, h: 768 })).toEqual({ x: 1024 - EDGE - 900, y: 768 - EDGE - 700, w: 900, h: 700 });
    expect(fit({ x: 0, y: 0, w: 900, h: 700 }, { w: 390, h: 600 })).toEqual({ x: EDGE, y: EDGE, w: 390 - 2 * EDGE, h: 600 - 2 * EDGE });
  });

  it("maps the arrow keys on the grip to a size change", () => {
    // The bottom grip changes the height only: Left and Right do nothing.
    expect(keyResize("ArrowRight", false)).toBeNull();
    expect(keyResize("ArrowDown", false)).toEqual({ dw: 0, dh: KEY_STEP });
    expect(keyResize("ArrowUp", true)).toEqual({ dw: 0, dh: -4 * KEY_STEP });
    expect(keyResize("Enter", false)).toBeNull();
    const r = initialRect(DESK);
    expect(resizedHeight(r, 300, 40, DESK)).toEqual({ ...r, h: r.h + 40 });
  });

  it("fills the screen on a phone width", () => {
    expect(isNarrow({ w: 390, h: 800 })).toBe(true);
    expect(isNarrow(DESK)).toBe(false);
  });

  it("reads a kept place only when every field is a number", () => {
    expect(parseStored('{"x":1,"y":2,"w":600,"h":400}')).toEqual({ x: 1, y: 2, w: 600, h: 400 });
    for (const bad of [null, "", "{", '{"x":1}', '{"x":"1","y":2,"w":3,"h":4}', '{"x":null,"y":2,"w":3,"h":4}']) expect(parseStored(bad), String(bad)).toBeNull();
  });
});
