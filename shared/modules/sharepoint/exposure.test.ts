import { describe, expect, it } from "vitest";
import { CELL_TEXT, NUMERIC } from "../../cellText";
import type { Finding } from "../../findings";
import { formatNumber } from "../../format";
import { RISK_LEVELS, type Readability } from "../../model";
import type { Row } from "../../rows";
import { NO_VALUE } from "../../words";
import { demoTenant } from "./demo";
import {
  COPILOT_KEY, copilotState, EXPOSURE_KEY, exposureCells, noScoreLine, noScoreReason, noScoreText, siteExposure, tenantExposure, tenantExposureFacts,
} from "./exposure";
import { EXPOSURE_MAX, EXPOSURE_WEIGHTS } from "./exposureWeights";
import { bundlesOf } from "./model";
import { rowsForBundle } from "./rows";
import { RULES, type FindingKind } from "./rules";
import { SP_VIEWS } from "./views";
import { COPILOT_WORD, NO_SCORE_WORD } from "./words";

const f = (kind: FindingKind, key = ""): Finding => ({ id: `${kind}:s1:${key}`, kind, level: RULES[kind].level, itemId: "s1", target: "", count: 1 });
const UNREAD_KINDS = new Set<FindingKind>(["notReadable", "notScanned"]);
/** Every readability but a full read, in the order of NO_SCORE_WORD. */
const UNSCORED: Readability[] = ["none", "pending", "partial"];

describe("exposure weights", () => {
  it("name every finding kind, and weigh a higher risk level more", () => {
    expect(Object.keys(EXPOSURE_WEIGHTS).sort()).toEqual(Object.keys(RULES).sort());
    const scored = (Object.keys(RULES) as FindingKind[]).filter((k) => !UNREAD_KINDS.has(k));
    const points = (level: string) => scored.filter((k) => RULES[k].level === level).map((k) => EXPOSURE_WEIGHTS[k].points);
    for (let i = 1; i < RISK_LEVELS.length; i++) {
      expect(Math.min(...points(RISK_LEVELS[i - 1]!))).toBeGreaterThan(Math.max(...points(RISK_LEVELS[i]!)));
    }
    for (const k of scored) expect(EXPOSURE_WEIGHTS[k].points).toBeGreaterThan(0);
  });

  it("give Copilot reach to broad access and Anyone links, and unlabelled to unlabelled files", () => {
    const of = (part: string) => (Object.keys(EXPOSURE_WEIGHTS) as FindingKind[]).filter((k) => EXPOSURE_WEIGHTS[k].copilot === part).sort();
    expect(of("reach")).toEqual(["anyoneEditLink", "anyoneLink", "everyone", "everyoneExceptExternal", "largeGroup"]);
    expect(of("unlabelled")).toEqual(["unlabelledFiles"]);
  });
});

describe("site exposure score", () => {
  it("is 0 for a clean site that was read", () => {
    expect(siteExposure("full", [])).toBe(0);
  });

  it("adds the weight of each kind, and grows slowly with more findings of one kind", () => {
    expect(siteExposure("full", [f("anyoneLink"), f("noSiteLabel")])).toBe(28);
    // Ten Anyone links: 25 × (1 + log10 10) = 50.
    expect(siteExposure("full", Array.from({ length: 10 }, (_, i) => f("anyoneLink", String(i))))).toBe(50);
  });

  it("stops at the maximum", () => {
    const many = (Object.keys(RULES) as FindingKind[]).flatMap((k) => Array.from({ length: 50 }, (_, i) => f(k, String(i))));
    expect(siteExposure("full", many)).toBe(EXPOSURE_MAX);
  });

  it("is no score for a site not read in full, whatever its findings", () => {
    for (const r of UNSCORED) {
      expect(siteExposure(r, [])).toBeNull();
      expect(siteExposure(r, [f("everyone"), f("anyoneLink")])).toBeNull();
    }
  });
});

describe("the Exposure cell", () => {
  it("names the reason for each site with no score", () => {
    const cell = (r: Readability) => exposureCells(r, [f("everyone")])[EXPOSURE_KEY];
    expect(UNSCORED.map(cell)).toEqual(["Not scored: not readable", "Not scored: scan due", "Not scored: partly read"]);
    expect(cell("full")).toBe(25);
    expect(UNSCORED.map(noScoreReason)).toEqual(Object.keys(NO_SCORE_WORD));
    expect(noScoreReason("full")).toBeNull();
  });

  it("shows the reason as the cell text, right-aligned like a number", () => {
    expect(CELL_TEXT.number(noScoreText("partial"), {} as Row)).toBe("Not scored: partly read");
    expect(CELL_TEXT.number(1234, {} as Row)).toBe(formatNumber(1234));
    expect(CELL_TEXT.number(null, {} as Row)).toBe(NO_VALUE);
    const column = SP_VIEWS.sites.columns.find((c) => c.key === EXPOSURE_KEY)!;
    expect(NUMERIC.has(column.format)).toBe(true);
  });
});

describe("Copilot readiness", () => {
  const reach = f("everyoneExceptExternal");
  const unlabelled = f("unlabelledFiles");

  it("is a risk where broad access or an Anyone link meets unlabelled files", () => {
    expect(copilotState("full", [reach, unlabelled])).toBe("risk");
    expect(copilotState("full", [f("anyoneLink"), unlabelled])).toBe("risk");
    expect(copilotState("partial", [reach, unlabelled])).toBe("risk");
  });

  it("is clear only for a site read in full", () => {
    expect(copilotState("full", [reach])).toBe("clear");
    expect(copilotState("full", [unlabelled])).toBe("clear");
    expect(copilotState("partial", [reach])).toBe("unknown");
  });

  it("is unknown for a site that was not read, never clear", () => {
    expect(copilotState("none", [])).toBe("unknown");
    expect(copilotState("pending", [reach, unlabelled])).toBe("unknown");
    expect(exposureCells("none", [])[COPILOT_KEY]).toBe(COPILOT_WORD.unknown);
  });
});

const cells = (exposure: number | string, copilot: string) => ({ [EXPOSURE_KEY]: exposure, [COPILOT_KEY]: copilot });
const noScore = (none: number, pending: number, partial: number) => ({ none, pending, partial });

describe("tenant exposure", () => {
  it("is the mean of the scored sites, and counts the unscored sites per reason and the Copilot-risk sites", () => {
    const t = tenantExposure([
      cells(10, COPILOT_WORD.clear),
      cells(41, COPILOT_WORD.risk),
      cells(noScoreText("none"), COPILOT_WORD.unknown),
      cells(noScoreText("partial"), COPILOT_WORD.risk),
      cells(noScoreText("partial"), COPILOT_WORD.unknown),
    ]);
    expect(t).toEqual({ score: 26, scored: 2, unscored: 3, noScore: noScore(1, 0, 2), copilotRisk: 2 });
  });

  it("writes the summary, with the sites without a score per reason", () => {
    expect(tenantExposureFacts({ score: 26, scored: 2, unscored: 12, noScore: noScore(8, 3, 1), copilotRisk: 1 })).toEqual([
      ["Tenant exposure", "26 of 100"],
      ["Copilot risk", "1 site"],
      ["Not scored", "12 sites have no score: 8 not readable, 3 scan due, 1 partly read"],
    ]);
    expect(noScoreLine({ score: null, scored: 0, unscored: 1, noScore: noScore(0, 1, 0), copilotRisk: 0 })).toBe("1 site has no score: 1 scan due");
    expect(tenantExposureFacts({ score: null, scored: 0, unscored: 0, noScore: noScore(0, 0, 0), copilotRisk: 0 })).toEqual([
      ["Tenant exposure", "No score: no site was read in full"],
      ["Copilot risk", "0 sites"],
    ]);
  });

  it("has no score when no site was read in full, never 0", () => {
    expect(tenantExposure([cells(noScoreText("pending"), COPILOT_WORD.unknown)]).score).toBeNull();
    expect(tenantExposure([]).score).toBeNull();
  });

  it("works on the demo tenant: a number only for sites read in full, a reason for every other site", () => {
    for (const seed of [1, 7, 42]) {
      const t = demoTenant(seed, Date.parse("2026-12-01T09:00:00Z"), 40);
      const now = Date.parse(t.startedAt);
      const rows = bundlesOf(t).map((b) => ({ readability: b.site.readability, cells: rowsForBundle(b, now).rows.sites[0]!.cells }));
      for (const r of rows) {
        const reason = noScoreReason(r.readability);
        expect(r.cells[EXPOSURE_KEY]).toEqual(reason ? noScoreText(reason) : expect.any(Number));
      }
      const sum = tenantExposure(rows.map((r) => r.cells));
      expect(sum.scored + sum.unscored).toBe(rows.length);
      expect(Object.values(sum.noScore).reduce((a, b) => a + b, 0)).toBe(sum.unscored);
      expect(sum.unscored).toBeGreaterThan(0);
      expect(sum.score).toBeGreaterThan(0);
    }
  });
});
