// HTTP routes. Every request passes the guard; state-changing routes need the app header and a
// loopback Origin. The API returns JSON only; static files come from the dist/ allow-list.
import { promises as fs } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Snapshot, SnapshotSummary } from "../shared/model";
import { APP_HEADER, refuseReason } from "./http/guard";
import type { StaticFile } from "./http/static";

export interface JobState {
  status: "idle" | "running" | "done" | "failed";
  phase: string;
  done: number;
  total: number;
  startedAt: string | null;
  snapshotId: string | null;
  error: string | null;
}

/** The static allow-list: a Map in tests, a StaticIndex that follows rebuilds when serving. */
export interface StaticLookup {
  get(urlPath: string): StaticFile | undefined | Promise<StaticFile | undefined>;
}

export interface SnapshotSource {
  list(): Promise<{ items: SnapshotSummary[]; unreadable: string[] }>;
  read(id: string): Promise<Snapshot>;
}

export interface AppDeps {
  ports: number[];
  demo: boolean;
  snapshots: SnapshotSource;
  files: StaticLookup;
  user: () => string | null;
  job: () => JobState;
  signIn: () => Promise<string>;
  signOut: () => Promise<void>;
  startCollect: () => JobState;
}

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
};

function send(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { ...SECURITY_HEADERS, "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

const SNAPSHOT_RE = /^\/api\/snapshots\/([0-9TZ-]{15,32})$/;

type Handler = (deps: AppDeps, res: ServerResponse, match: RegExpExecArray) => Promise<void>;

const ROUTES: { method: string; re: RegExp; run: Handler }[] = [
  { method: "GET", re: /^\/api\/status$/, run: async (d, res) => send(res, 200, { demo: d.demo, user: d.user(), job: d.job() }) },
  { method: "GET", re: /^\/api\/snapshots$/, run: async (d, res) => send(res, 200, await d.snapshots.list()) },
  { method: "GET", re: SNAPSHOT_RE, run: async (d, res, m) => send(res, 200, await d.snapshots.read(m[1]!)) },
  { method: "POST", re: /^\/api\/signin$/, run: async (d, res) => send(res, 200, { user: await d.signIn() }) },
  { method: "POST", re: /^\/api\/signout$/, run: async (d, res) => { await d.signOut(); send(res, 200, { user: null }); } },
  { method: "POST", re: /^\/api\/collect$/, run: async (d, res) => send(res, 202, d.startCollect()) },
];

async function serveFile(deps: AppDeps, path: string, res: ServerResponse): Promise<void> {
  const f = await deps.files.get(path);
  if (!f) return send(res, 404, { error: "Not found." });
  res.writeHead(200, { ...SECURITY_HEADERS, "Content-Type": f.type });
  res.end(await fs.readFile(f.file));
}

/** Runs the matching API route, else serves a static file. */
async function route(deps: AppDeps, method: string, path: string, res: ServerResponse): Promise<void> {
  for (const r of ROUTES) {
    const m = r.re.exec(path);
    if (m && r.method === method) return r.run(deps, res, m);
  }
  if (path.startsWith("/api/")) return send(res, 404, { error: "Unknown API route." });
  if (method !== "GET") return send(res, 405, { error: "Method not allowed." });
  return serveFile(deps, path, res);
}

export function createHandler(deps: AppDeps) {
  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const method = req.method ?? "GET";
    const reason = refuseReason({ method, origin: req.headers.origin, host: req.headers.host, appHeader: req.headers[APP_HEADER] as string | undefined }, deps.ports);
    if (reason) return send(res, 403, { error: reason });
    try {
      await route(deps, method, new URL(req.url ?? "/", "http://127.0.0.1").pathname, res);
    } catch (err) {
      send(res, statusFor(err), { error: err instanceof Error ? err.message : "Request failed." });
    }
  };
}

function statusFor(err: unknown): number {
  const code = (err as { code?: string }).code;
  if (code === "ENOENT") return 404;
  if (err instanceof HttpStatusError) return err.status;
  return 500;
}

/** An error with the HTTP status the API returns for it. */
export class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}
