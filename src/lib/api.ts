// Calls to the local server. Responses are checked with the shared schemas before use.
import { z } from "zod";
import { snapshotSchema, snapshotSummarySchema, type Snapshot } from "../../shared/model";

const jobSchema = z.object({
  status: z.enum(["idle", "running", "done", "failed"]),
  phase: z.string(),
  done: z.number(),
  total: z.number(),
  startedAt: z.string().nullable(),
  snapshotId: z.string().nullable(),
  error: z.string().nullable(),
});
export type Job = z.infer<typeof jobSchema>;

const statusSchema = z.object({ demo: z.boolean(), user: z.string().nullable(), job: jobSchema });
export type ServerStatus = z.infer<typeof statusSchema>;

const listSchema = z.object({ items: z.array(snapshotSummarySchema), unreadable: z.array(z.string()) });
export type SnapshotList = z.infer<typeof listSchema>;

/** The header the server needs on every state-changing request. */
const APP_HEADERS = { "X-M365Gov": "1" };

async function call<T>(schema: z.ZodType<T>, url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("The local server does not answer. Start it with npm run serve, then try again.");
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const msg = (body as { error?: unknown } | null)?.error;
    throw new Error(typeof msg === "string" ? msg : `The server answered ${res.status}.`);
  }
  return schema.parse(body);
}

const post = { method: "POST", headers: APP_HEADERS };

export const api = {
  status: () => call(statusSchema, "/api/status"),
  snapshots: () => call(listSchema, "/api/snapshots"),
  snapshot: (id: string): Promise<Snapshot> => call(snapshotSchema, `/api/snapshots/${encodeURIComponent(id)}`),
  signIn: () => call(z.object({ user: z.string().nullable() }), "/api/signin", post),
  signOut: () => call(z.object({ user: z.null() }), "/api/signout", post),
  collect: () => call(jobSchema, "/api/collect", post),
};
