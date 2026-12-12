// The common data model, shared by the server and the dashboard: risk levels, readability, run
// and table shapes. Each module (shared/modules/<id>/model.ts) holds its own record types.
// Findings are not stored: they are derived from what a module read, so a changed rule applies
// to old runs too.
import { z } from "zod";

export const RISK_LEVELS = ["high", "medium", "low"] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

/** The modules that exist, in navigation order. A module is added here and in each registry
 *  (shared/registry.ts, server/modules/registry.ts, src/modules/registry.ts; tasks/todo.md). */
export const MODULE_IDS = ["sharepoint", "licenses", "guests", "groups", "onedrive", "teams", "tenant"] as const;
export type ModuleId = (typeof MODULE_IDS)[number];

/** Whether the signed-in account could read an item's details (D-002, D-005); "pending": the
 *  detailed scan has not reached the item yet (D-007), so only the first layer speaks for it. */
export const READABILITY = ["full", "partial", "none", "pending"] as const;
export type Readability = (typeof READABILITY)[number];

export const isoDate = z.string().min(10).max(40);

export const personSchema = z.object({
  name: z.string().max(256),
  email: z.string().max(320).nullable(),
});
export type Person = z.infer<typeof personSchema>;

/** A step of a scan that failed on its own; the item is then "partial" (D-005). */
export const collectErrorSchema = z.object({
  module: z.enum(MODULE_IDS),
  itemId: z.string().max(512).nullable(),
  step: z.string().max(64),
  message: z.string().max(1000),
});
export type CollectError = z.infer<typeof collectErrorSchema>;

// ---- API shapes (server answers, checked again by the dashboard) ----

export const RUN_STATES = ["running", "stopped", "done"] as const;
export type RunState = (typeof RUN_STATES)[number];

export const runSummarySchema = z.object({
  id: z.string(),
  demo: z.boolean(),
  tenantDomain: z.string(),
  startedAt: isoDate,
  finishedAt: isoDate.nullable(),
  state: z.enum(RUN_STATES),
  /** The modules this run read (D-007, modules item 3). */
  modules: z.array(z.enum(MODULE_IDS)),
  /** What started the run: every item, or the items an operator asked for. */
  scope: z.enum(["all", "selected"]),
  items: z.number().int().nonnegative(),
});
export type RunSummary = z.infer<typeof runSummarySchema>;

export const coverageSchema = z.object({
  total: z.number().int().nonnegative(),
  full: z.number().int().nonnegative(),
  partial: z.number().int().nonnegative(),
  none: z.number().int().nonnegative(),
  pending: z.number().int().nonnegative(),
  errors: z.number().int().nonnegative(),
  /** Items this run did not list or scan, kept with an earlier run's results; an older run file has none. */
  carried: z.number().int().nonnegative().default(0),
  /** Items whose results come from a scan before this run (their own scan date); an older run file has none. */
  earlier: z.number().int().nonnegative().default(0),
});
export type Coverage = z.infer<typeof coverageSchema>;

/** One kind of request that had failed tries in a run: per status, place and outcome. */
export const requestFailureSchema = z.object({
  /** The last failed try's HTTP status; null when no answer came (network). */
  status: z.number().int().nullable(),
  /** Host and path with the IDs taken out; no query, a download address as its host only. */
  place: z.string(),
  /** "failed": the request ended in an error; "retried": a later try got it. */
  outcome: z.enum(["failed", "retried"]),
  requests: z.number().int().nonnegative(),
  tries: z.number().int().nonnegative(),
  lastAt: isoDate,
  message: z.string(),
});
export type RequestFailure = z.infer<typeof requestFailureSchema>;

/** The failed requests of a run: totals, and the kinds with the most requests (REQUESTS_SHOWN). */
export const requestsSchema = z.object({
  failed: z.number().int().nonnegative(),
  retried: z.number().int().nonnegative(),
  kinds: z.number().int().nonnegative(),
  top: z.array(requestFailureSchema),
});
export type Requests = z.infer<typeof requestsSchema>;

export const runDetailSchema = runSummarySchema.extend({
  tenantId: z.string(),
  /** Requests with failed tries; an older run file has none recorded. */
  requests: requestsSchema,
  /** Coverage per module that the run read. */
  coverage: z.partialRecord(z.enum(MODULE_IDS), coverageSchema),
  totals: z.record(z.string(), z.number().int().nonnegative()),
  /**
   * What the changes view compares with. "ready": the earlier run named here; "first": no earlier
   * finished run of this tenant; "unfinished": this run has not ended, so nothing is compared yet.
   */
  compare: z.object({
    status: z.enum(["ready", "first", "unfinished"]),
    id: z.string().nullable(),
    startedAt: z.string().nullable(),
  }),
});
export type RunDetail = z.infer<typeof runDetailSchema>;

export const sortValueSchema = z.union([z.string(), z.number(), z.null()]);

export const rowSchema = z.object({
  key: z.string(),
  module: z.enum(MODULE_IDS),
  itemId: z.string(),
  level: z.enum(RISK_LEVELS).nullable(),
  cells: z.record(z.string(), sortValueSchema),
});

export const rowsPageSchema = z.object({ total: z.number().int().nonnegative(), offset: z.number().int().nonnegative(), rows: z.array(rowSchema) });
export type RowsPage = z.infer<typeof rowsPageSchema>;

/** One value of a group's tag cells, with how many of the group's rows have it and their top risk. */
export const groupTagSchema = z.object({ value: z.string(), level: z.enum(RISK_LEVELS).nullable(), count: z.number().int().nonnegative() });
export type GroupTag = z.infer<typeof groupTagSchema>;

/** One item (site) of a grouped view: its rows that match the query, summed up. */
export const groupRowSchema = z.object({
  key: z.string(),
  module: z.enum(MODULE_IDS),
  itemId: z.string(),
  level: z.enum(RISK_LEVELS).nullable(),
  title: z.string(),
  rows: z.number().int().nonnegative(),
  tags: z.array(groupTagSchema),
});
export type GroupRow = z.infer<typeof groupRowSchema>;

/** A page of group rows; `rows` counts every matching row of every group. */
export const groupsPageSchema = z.object({
  total: z.number().int().nonnegative(),
  rows: z.number().int().nonnegative(),
  offset: z.number().int().nonnegative(),
  groups: z.array(groupRowSchema),
});
export type GroupsPage = z.infer<typeof groupsPageSchema>;
