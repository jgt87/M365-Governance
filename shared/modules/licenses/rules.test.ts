import { describe, expect, it } from "vitest";
import { licenses } from ".";
import { demoLicenses } from "./demo";
import { productBundle, userBundle, type LicenseUser, type Product } from "./model";
import { rowsForBundle } from "./rows";
import { findingsForBundle, lastSeen, LIMITS } from "./rules";
import { productTitle } from "./skus";
import { LIC_VIEWS } from "./views";
import { NOT_AVAILABLE, NOT_SET, PS_NOT_CONNECTED } from "./words";
import { createHash } from "node:crypto";

/** The demo users without the shared mailbox mark, hashed before it was added (2026-12-11). */
const DEMO_USERS_HASH = "f206fa8c01cca251";

const NOW = Date.parse("2026-12-01T09:00:00Z");
const DAY = 86_400_000;
const product = (over: Partial<Product> = {}): Product => ({ id: "p", name: "SPE_E3", title: "Microsoft 365 E3", status: "Enabled", enabled: 10, warning: 0, suspended: 0, assigned: 10, appliesTo: "User", ...over });
const user = (over: Partial<LicenseUser> = {}): LicenseUser => ({
  id: "u", name: "Ada Verhoef", upn: "ada@demo-tenant.example", enabled: true, guest: false, products: ["SPE_E3"],
  lastActivity: "2026-11-30", activityKnown: true, lastSignIn: "2026-11-30T08:00:00Z", signInKnown: true, ...over,
});
const kinds = (b: Parameters<typeof findingsForBundle>[0]) => findingsForBundle(b, NOW).map((f) => f.kind);

describe("license rules", () => {
  it("counts unused licenses, more than the limit as medium", () => {
    expect(kinds(productBundle(product()))).toEqual([]);
    expect(findingsForBundle(productBundle(product({ assigned: 7 })), NOW)).toMatchObject([{ kind: "unused", level: "low", count: 3 }]);
    expect(kinds(productBundle(product({ enabled: 30, assigned: 30 - LIMITS.manyUnused })))).toEqual(["manyUnused"]);
  });

  it("flags suspended and expiring subscriptions", () => {
    expect(kinds(productBundle(product({ status: "Suspended", enabled: 0, assigned: 3 })))).toEqual(["suspended"]);
    expect(kinds(productBundle(product({ status: "Warning", enabled: 0, warning: 10 })))).toEqual(["expiring"]);
  });

  it("flags disabled, inactive and guest users with a license", () => {
    expect(kinds(userBundle(user()))).toEqual([]);
    expect(kinds(userBundle(user({ enabled: false })))).toEqual(["disabledLicensed"]);
    const old = new Date(NOW - (LIMITS.inactiveDays + 1) * DAY).toISOString();
    expect(kinds(userBundle(user({ lastActivity: old.slice(0, 10), lastSignIn: old })))).toEqual(["inactiveLicensed"]);
    expect(kinds(userBundle(user({ guest: true })))).toEqual(["guestLicensed"]);
  });

  it("flags a license and an enabled account after the end date, and an end date soon", () => {
    const at = (days: number) => new Date(NOW + days * DAY).toISOString();
    expect(kinds(userBundle(user({ leaveDate: at(-1), leaveKnown: true }))).sort()).toEqual(["enabledAfterLeave", "licenseAfterLeave"]);
    expect(kinds(userBundle(user({ leaveDate: at(-1), leaveKnown: true, enabled: false })))).toEqual(["licenseAfterLeave"]);
    expect(findingsForBundle(userBundle(user({ leaveDate: at(LIMITS.leavingDays), leaveKnown: true })), NOW)).toMatchObject([{ kind: "leavingSoon", level: "low" }]);
    expect(kinds(userBundle(user({ leaveDate: at(LIMITS.leavingDays + 1), leaveKnown: true })))).toEqual([]);
    // Unknown or not set: no finding. Runs from before D-024 have neither field.
    expect(kinds(userBundle(user({ leaveDate: at(-1), leaveKnown: false })))).toEqual([]);
    expect(kinds(userBundle(user({ leaveDate: null, leaveKnown: true })))).toEqual([]);
  });

  it("shows the end date as a date, Not set or Not available", () => {
    const cell = (over: Partial<LicenseUser>) => rowsForBundle(userBundle(user(over)), NOW).rows.users[0]!.cells.leaveDate;
    expect(cell({ leaveDate: "2026-12-31T00:00:00Z", leaveKnown: true })).toBe("2026-12-31T00:00:00Z");
    expect(cell({ leaveDate: null, leaveKnown: true })).toBe(NOT_SET);
    expect(cell({})).toBe(NOT_AVAILABLE);
  });

  it("never calls a user inactive on unknown data", () => {
    const unknown = user({ activityKnown: false, signInKnown: false, lastActivity: null, lastSignIn: null });
    expect(lastSeen(unknown)).toBeUndefined();
    expect(kinds(userBundle(unknown))).toEqual([]);
    expect(lastSeen(user({ activityKnown: false, lastActivity: null }))).toBe("2026-11-30T08:00:00Z");
    expect(licenses.item(userBundle(unknown)).readability).toBe("partial");
  });

  it("names a product from Microsoft's list, by skuId or code, and keeps an unknown code", () => {
    expect(productTitle("SPE_E3")).toBe("Microsoft 365 E3");
    expect(productTitle("ANY_CODE", "05E9A617-0261-4CEE-BB44-138D3EF5D965")).toBe("Microsoft 365 E3");
    expect(productTitle("NOT_A_PRODUCT_CODE")).toBe("NOT_A_PRODUCT_CODE");
    expect(rowsForBundle(productBundle(product()), NOW).rows.products[0]!.cells).toMatchObject({ name: "Microsoft 365 E3", code: "SPE_E3" });
  });

  it("counts suspended licenses as bought, not as unused", () => {
    const r = rowsForBundle(productBundle(product({ status: "Suspended", enabled: 0, suspended: 3, assigned: 2 })), NOW).rows.products[0]!;
    expect([r.cells.bought, r.cells.unused]).toEqual([3, 0]);
  });

  it("shows unknown activity and sign-in as Not available", () => {
    const r = rowsForBundle(userBundle(user({ activityKnown: false, signInKnown: false })), NOW).rows.users[0]!;
    expect([r.cells.lastActivity, r.cells.lastSignIn]).toEqual([NOT_AVAILABLE, NOT_AVAILABLE]);
  });

  it("gives every demo row a cell for each column but the scan time, and stays the same per seed", () => {
    const all = demoLicenses().map((b) => rowsForBundle(b, NOW));
    for (const [v, def] of Object.entries(LIC_VIEWS)) {
      for (const r of all.flatMap((x) => x.rows[v as keyof typeof LIC_VIEWS])) {
        for (const c of def.columns.filter((c) => c.key !== "scanned")) expect(r.cells, `${v}.${c.key}`).toHaveProperty(c.key);
      }
    }
    expect(JSON.stringify(demoLicenses())).toBe(JSON.stringify(demoLicenses()));
    expect(new Set(all.flatMap((x) => x.findings.map((f) => f.kind))).size).toBeGreaterThanOrEqual(4);
  });

  it("flags a licensed shared mailbox only when PowerShell read it as one (D-026)", () => {
    expect(findingsForBundle(userBundle(user({ sharedMailbox: "yes" })), NOW)).toMatchObject([{ kind: "sharedMailboxLicensed", level: "low" }]);
    for (const state of ["no", "notConnected", "notReadable", undefined] as const) expect(kinds(userBundle(user({ sharedMailbox: state })))).toEqual([]);
    expect(kinds(userBundle(user({ sharedMailbox: "yes", products: [] })))).toEqual([]);
  });

  it("shows the shared mailbox cell: yes, no, not connected, not readable, or Not available in older runs", () => {
    const cell = (sharedMailbox: LicenseUser["sharedMailbox"]) => rowsForBundle(userBundle(user({ sharedMailbox })), NOW).rows.users[0]!.cells.mailbox;
    expect([cell("yes"), cell("no"), cell("notConnected"), cell("notReadable"), cell(undefined)]).toEqual(["Yes", "No", PS_NOT_CONNECTED, "Not readable", NOT_AVAILABLE]);
    expect(PS_NOT_CONNECTED).toBe("Not readable: PowerShell not connected");
  });

  it("marks demo shared mailboxes from their own generator, without changing the other draws", () => {
    const users = demoLicenses().filter((b) => b.kind === "user").map((b) => (b.kind === "user" ? b.user : null)!);
    expect(users.some((u) => u.sharedMailbox === "yes")).toBe(true);
    expect(users.every((u) => u.sharedMailbox === "yes" || u.sharedMailbox === "no")).toBe(true);
    const plain = users.map(({ sharedMailbox: _m, ...u }) => u);
    expect(createHash("sha256").update(JSON.stringify(plain)).digest("hex").slice(0, 16)).toBe(DEMO_USERS_HASH);
  });
});
