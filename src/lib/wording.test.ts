import { describe, expect, it } from "vitest";
import { RUN_STATES } from "../../shared/model";
import { EMPTY_TABLE_TEXT } from "./wording";

describe("empty table text", () => {
  it("says 'nothing found' only for a finished run", () => {
    for (const state of RUN_STATES) {
      expect(/nothing found/i.test(EMPTY_TABLE_TEXT[state]), state).toBe(state === "done");
    }
    expect(EMPTY_TABLE_TEXT.stopped).toMatch(/not read, not safe/);
  });
});
