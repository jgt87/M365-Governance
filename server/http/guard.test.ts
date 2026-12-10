import { describe, expect, it } from "vitest";
import { isLoopbackOrigin, refuseReason } from "./guard";

const P = 5230;

describe("guard", () => {
  it("accepts exact loopback origins on the port", () => {
    for (const o of ["http://127.0.0.1:5230", "http://localhost:5230", "http://[::1]:5230"]) expect(isLoopbackOrigin(o, P)).toBe(true);
  });

  it("refuses look-alike origins", () => {
    const bad = [
      "http://localhost.evil.example:5230", "http://127.0.0.1.evil.example:5230", "http://localhost@evil.example:5230",
      "http://user@localhost:5230", "https://localhost:5230", "http://localhost:5231", "http://localhost", "null", "", undefined,
      "http://localhost:5230/path",
    ];
    for (const o of bad) expect(isLoopbackOrigin(o, P), String(o)).toBe(false);
  });

  it("lets GET pass with a loopback host only", () => {
    expect(refuseReason({ method: "GET", origin: undefined, host: "127.0.0.1:5230", appHeader: undefined }, [P])).toBeNull();
    expect(refuseReason({ method: "GET", origin: undefined, host: "evil.example:5230", appHeader: undefined }, [P])).not.toBeNull();
  });

  it("needs the header and a loopback origin for POST", () => {
    const ok = { method: "POST", origin: "http://127.0.0.1:5230", host: "127.0.0.1:5230", appHeader: "1" };
    expect(refuseReason(ok, [P])).toBeNull();
    expect(refuseReason({ ...ok, appHeader: undefined }, [P])).toMatch(/header/);
    expect(refuseReason({ ...ok, origin: "http://evil.example" }, [P])).toMatch(/Origin/);
  });
});
