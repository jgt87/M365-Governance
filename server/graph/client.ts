// Read-only HTTP client for Microsoft Graph and SharePoint REST (D-006).
// It has no method other than GET, so no collector can write to the tenant by mistake.
// GET is idempotent, so transport errors, 429 and 5xx are retried with backoff and a capped
// Retry-After. fetch, sleep and random are injected so tests run offline.

import type { Throttle } from "./throttle";

export type Resource = "graph" | "sharepoint";

/** Microsoft Graph root; collectors add the version and path. */
export const GRAPH = "https://graph.microsoft.com";

export interface ClientDeps {
  fetch: typeof fetch;
  token: (resource: Resource) => Promise<string>;
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  maxTries?: number;
  /** Shared by every request of a run: on 429/503 all requests wait (D-007). */
  throttle?: Throttle;
  /** Names the tool to Microsoft, as its throttling guidance asks ("NONISV|<company>|<app>/<version>"). */
  userAgent?: string;
}

/** Answers that mean "slow down": every worker waits, not only the one that got it. */
const THROTTLE_STATUS = new Set([429, 503]);

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const RETRY_STATUS = new Set([408, 429, 500, 502, 503, 504]);
const MAX_WAIT_MS = 60_000;
/** Pause before a list starts again from its first page (getAllRestarting). */
const RESTART_WAIT_MS = 20_000;

export function retryDelay(attempt: number, retryAfter: string | null, random: () => number): number {
  const seconds = retryAfter ? Number(retryAfter) : NaN;
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1000, MAX_WAIT_MS);
  const base = Math.min(1000 * 2 ** attempt, MAX_WAIT_MS);
  return Math.round(base / 2 + random() * (base / 2));
}

/** The error text from a Graph or SharePoint error body, short and without tokens. */
function errorText(status: number, body: string): string {
  const m = /"message"\s*:\s*(?:\{\s*"[^"]*"\s*:\s*)?"([^"]{1,300})"/.exec(body);
  return `${status}${m ? `: ${m[1]}` : ""}`;
}

export class ReadOnlyClient {
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly random: () => number;
  private readonly maxTries: number;

  constructor(private readonly deps: ClientDeps) {
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.random = deps.random ?? Math.random;
    this.maxTries = deps.maxTries ?? 5;
  }

  async get<T>(resource: Resource, url: string, headers: Record<string, string> = {}): Promise<T> {
    for (let attempt = 0; ; attempt++) {
      const last = attempt + 1 >= this.maxTries;
      const res = await this.send(resource, url, headers, attempt);
      if (res instanceof Error) {
        if (last) throw res;
        await this.sleep(retryDelay(attempt, null, this.random));
        continue;
      }
      if (res.ok) return (await res.json()) as T;
      const body = await res.text();
      if (last || !RETRY_STATUS.has(res.status)) throw new HttpError(res.status, errorText(res.status, body));
      // With a throttle, a 429/503 pause is already waited for in acquire(), by every worker.
      if (!(this.deps.throttle && THROTTLE_STATUS.has(res.status))) await this.sleep(retryDelay(attempt, res.headers.get("retry-after"), this.random));
    }
  }

  /** One request through the throttle; a transport error is returned, not thrown. */
  private async send(resource: Resource, url: string, headers: Record<string, string>, attempt: number): Promise<Response | Error> {
    const t = this.deps.throttle;
    await t?.acquire();
    let throttled: number | null = null;
    try {
      const res = await this.deps.fetch(url, { method: "GET", headers: await this.headers(resource, headers) });
      if (THROTTLE_STATUS.has(res.status)) throttled = retryDelay(attempt, res.headers.get("retry-after"), this.random);
      return res;
    } catch (err) {
      return err instanceof Error ? err : new Error(String(err));
    } finally {
      t?.release(throttled);
    }
  }

  /** Follows `@odata.nextLink` (Graph) or `odata.nextLink` (SharePoint) until the last page. */
  async getAll<T>(resource: Resource, url: string, headers: Record<string, string> = {}, maxPages = 500): Promise<T[]> {
    const out: T[] = [];
    let next: string | undefined = url;
    for (let page = 0; next && page < maxPages; page++) {
      const body: { value?: T[]; "@odata.nextLink"?: string; "odata.nextLink"?: string } = await this.get(resource, next, headers);
      out.push(...(body.value ?? []));
      next = body["@odata.nextLink"] ?? body["odata.nextLink"];
    }
    return out;
  }

  /**
   * getAll that starts again from the first page when a later page keeps failing with a 5xx. Usage
   * reports page with a continuation token that Graph can refuse for good ("503: The continuation
   * cannot be processed currently. Retry this request.", operator, 2026-12-11): retrying that same
   * token does not help, a new read from page one gets new tokens. Waits RESTART_WAIT_MS times the
   * restart number first.
   */
  async getAllRestarting<T>(resource: Resource, url: string, restarts = 2): Promise<T[]> {
    for (let restart = 0; ; restart++) {
      try {
        return await this.getAll<T>(resource, url);
      } catch (err) {
        if (restart >= restarts || !(err instanceof HttpError) || err.status < 500) throw err;
        await this.sleep(RESTART_WAIT_MS * (restart + 1));
      }
    }
  }

  private async headers(resource: Resource, extra: Record<string, string>): Promise<Record<string, string>> {
    const accept = resource === "sharepoint" ? "application/json;odata=nometadata" : "application/json";
    const agent: Record<string, string> = this.deps.userAgent ? { "User-Agent": this.deps.userAgent } : {};
    return { Accept: accept, ...agent, ...extra, Authorization: `Bearer ${await this.deps.token(resource)}` };
  }
}

/** Runs `fn` over `items` with at most `limit` calls at a time; results keep input order. */
export async function mapPool<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}
