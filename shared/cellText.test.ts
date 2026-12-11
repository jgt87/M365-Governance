import { describe, expect, it } from "vitest";
import { CELL_TEXT } from "./cellText";
import { formatNumber } from "./format";
import type { Row } from "./rows";
import { NO_VALUE } from "./words";

const row = {} as Row;

describe("number cells", () => {
  it("show a number formatted, an empty value as a dash, and a text as it is", () => {
    expect(CELL_TEXT.number(1234, row)).toBe(formatNumber(1234));
    expect(CELL_TEXT.number(0, row)).toBe("0");
    expect(CELL_TEXT.number(null, row)).toBe(NO_VALUE);
    // A reason in place of a number ("Not scored: …") must stay visible, not turn into a dash.
    expect(CELL_TEXT.number("Not scored: partly read", row)).toBe("Not scored: partly read");
  });
});
