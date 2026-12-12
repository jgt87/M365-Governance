import { describe, expect, it } from "vitest";
import { normalTenant, tenantIdError, tenantNameError, tenantSchema, tenantSwitched } from "./tenant";

const ID = "1a2b3c4d-0000-4000-8000-123456789abc";

describe("tenant name", () => {
  it("takes a DNS label and an empty value", () => {
    for (const ok of ["", "contoso", "Contoso-Test", "a", "a1"]) expect(tenantNameError(ok), ok).toBeNull();
  });

  it("refuses a space before or after, inside, a dot, an edge hyphen and a long name", () => {
    for (const bad of [" contoso", "contoso ", " contoso ", "con toso", "contoso.onmicrosoft.com", "-contoso", "contoso-", "a".repeat(64), "\tcontoso"]) {
      expect(tenantNameError(bad), JSON.stringify(bad)).not.toBeNull();
    }
  });
});

describe("tenant ID", () => {
  it("takes a GUID and an empty value", () => {
    expect(tenantIdError(ID)).toBeNull();
    expect(tenantIdError(ID.toUpperCase())).toBeNull();
    expect(tenantIdError("")).toBeNull();
  });

  it("refuses a space before or after and other forms", () => {
    for (const bad of [` ${ID}`, `${ID} `, `${ID}\n`, "1a2b3c4d", `{${ID}}`]) expect(tenantIdError(bad), JSON.stringify(bad)).not.toBeNull();
  });
});

describe("the tenant request", () => {
  it("refuses a padded value on the server too, and takes null", () => {
    expect(tenantSchema.safeParse({ name: " contoso", id: null }).success).toBe(false);
    expect(tenantSchema.safeParse({ name: "contoso", id: `${ID} ` }).success).toBe(false);
    expect(tenantSchema.safeParse({ name: null, id: null }).success).toBe(true);
  });

  it("stores lower case and tells a switch by the ID only", () => {
    expect(normalTenant({ name: "Contoso", id: ID.toUpperCase() })).toEqual({ name: "contoso", id: ID });
    expect(tenantSwitched({ name: "a", id: ID }, { name: "b", id: ID })).toBe(false);
    expect(tenantSwitched({ name: null, id: null }, { name: null, id: ID })).toBe(true);
  });
});
