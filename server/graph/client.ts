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
  /** One line per failed request, for the console: status, host and path, try number; no tokens. */
  log?: (line: string) => void;
  /** One event per request that had a failed try: it failed in the end, or a retry got it. */
  onRequest?: (e: RequestEvent) => void;
}

/**
 * A request with at least one failed try. `status` is the last failed try's (null: no answer);
 * `url` is the request's address, for requestPlace(); never stored as it is.
 */
export interface RequestEvent {
  url: string;
  download: boolean;
  status: number | null;
  outcome: "failed" | "retried";
  tries: number;
  message: string;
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
/**
 * A report download address is tried DOWNLOAD_TRIES times; then Graph is asked for a new address,
 * at most DOWNLOAD_ADDRESSES addresses in all, NEW_ADDRESS_WAIT_MS apart. One address failed five
 * times in a row with 502 while Graph itself answered (operator, 2026-12-11).
 */
const DOWNLOAD_TRIES = 2;
const DOWNLOAD_ADDRESSES = 3;
const NEW_ADDRESS_WAIT_MS = 20_000;
/**
 * A request's place for the log: host and path, never the query (page tokens). A pre-authenticated
 * download address is a credential in its path, so it shows as its host only.
 */
export function where(url: string, withPath: boolean): string {
  const u = new URL(url);
  return withPath ? `${u.host}${u.pathname}` : `${u.host} (report download address)`;
}

const isOk = (res: Response): boolean => res.ok;

/** A failed try as an error: a transport error as it is, an answer as an HttpError with its text. */
const asError = async (res: Response | Error): Promise<Error> => (res instanceof Error ? res : new HttpError(res.status, errorText(res.status, await res.text())));

/** A transport error or a RETRY_STATUS answer is worth another try. */
const retryable = (err: Error): boolean => !(err instanceof HttpError) || RETRY_STATUS.has(err.status);

/** A report file is CSV text, not JSON. */
const ANY_TYPE = { Accept: "*/*" };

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

  /** A line for the console log, when the client has one. */
  log(line: string): void {
    this.deps.log?.(line);
  }

  async get<T>(resource: Resource, url: string, headers: Record<string, string> = {}): Promise<T> {
    const res = await this.retrying({ url, download: false }, (attempt) => this.send(resource, url, headers, attempt, {}), isOk);
    return (await res.json()) as T;
  }

  /**
   * A Graph report as one CSV file. Graph answers 302 with a pre-authenticated download address,
   * valid for a few minutes; that address gets no token (it needs none, and is not Graph).
   * design: one file has no page tokens to refuse, unlike the paged JSON form (operator, 2026-12-11).
   * A download that keeps failing with a retryable error gets a new address from Graph (DOWNLOAD_ADDRESSES).
   */
  async getReportFile(url: string): Promise<string> {
    for (let address = 1; ; address++) {
      const text = await this.reportOnce(url, address >= DOWNLOAD_ADDRESSES);
      if (text !== null) return text;
      this.log(`report download failed; asking Graph for a new download address (address ${address + 1} of ${DOWNLOAD_ADDRESSES})`);
      await this.sleep(NEW_ADDRESS_WAIT_MS);
    }
  }

  /** One report request and its download; null when the download failed and a new address may help. */
  private async reportOnce(url: string, last: boolean): Promise<string | null> {
    const first = await this.retrying({ url, download: false }, (attempt) => this.send("graph", url, ANY_TYPE, attempt, { redirect: "manual" }), (r) => r.ok || r.status === 302);
    if (first.ok) return first.text();
    const location = first.headers.get("location");
    if (!location || new URL(location).protocol !== "https:") throw new HttpError(502, "502: The report answer had no download address.");
    try {
      const file = await this.retrying({ url: location, download: true }, (attempt) => this.send("graph", location, ANY_TYPE, attempt, { token: false, tries: DOWNLOAD_TRIES }), isOk, DOWNLOAD_TRIES);
      return await file.text();
    } catch (err) {
      if (last || (err instanceof HttpError && !RETRY_STATUS.has(err.status))) throw err;
      return null;
    }
  }

  /**
   * Sends until `done` holds, retrying transport errors and RETRY_STATUS with backoff, at most `tries`
   * times. A request with a failed try is reported once to onRequest, as failed or retried.
   */
  private async retrying(req: Pick<RequestEvent, "url" | "download">, call: (attempt: number) => Promise<Response | Error>, done: (res: Response) => boolean, tries = this.maxTries): Promise<Response> {
    let failure: Pick<RequestEvent, "status" | "message"> | null = null;
    for (let attempt = 0; ; attempt++) {
      const last = attempt + 1 >= tries;
      const res = await call(attempt);
      if (!(res instanceof Error) && done(res)) {
        if (failure) this.report(req, failure, "retried", attempt);
        return res;
      }
      const err = await asError(res);
      failure = { status: err instanceof HttpError ? err.status : null, message: err.message };
      if (last || !retryable(err)) {
        this.report(req, failure, "failed", attempt + 1);
        throw err;
      }
      await this.pause(attempt, res);
    }
  }

  /** The wait before a retry. With a throttle, a 429/503 pause is already waited for in acquire(), by every worker. */
  private async pause(attempt: number, res: Response | Error): Promise<void> {
    if (res instanceof Error) return this.sleep(retryDelay(attempt, null, this.random));
    if (!(this.deps.throttle && THROTTLE_STATUS.has(res.status))) await this.sleep(retryDelay(attempt, res.headers.get("retry-after"), this.random));
  }

  private report(req: Pick<RequestEvent, "url" | "download">, failure: Pick<RequestEvent, "status" | "message">, outcome: RequestEvent["outcome"], tries: number): void {
    this.deps.onRequest?.({ ...req, ...failure, outcome, tries });
  }

  /**
   * One request through the throttle; a transport error is returned, not thrown. A token that cannot
   * be had is thrown before the request and not retried: the public app's refused SharePoint token
   * was asked five times per request, with backoff, for every site (operator, 2026-12-11).
   */
  private async send(resource: Resource, url: string, headers: Record<string, string>, attempt: number, opts: { redirect?: RequestRedirect; token?: boolean; tries?: number }): Promise<Response | Error> {
    const init = await this.init(resource, headers, opts);
    const t = this.deps.throttle;
    await t?.acquire();
    let throttled: number | null = null;
    const place = where(url, opts.token !== false);
    const tries = opts.tries ?? this.maxTries;
    try {
      const res = await this.deps.fetch(url, init);
      if (THROTTLE_STATUS.has(res.status)) throttled = retryDelay(attempt, res.headers.get("retry-after"), this.random);
      if (!res.ok && res.status !== 302) this.failed(`${res.status} on GET ${place}`, attempt, tries);
      return res;
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err));
      this.failed(`no answer on GET ${place}`, attempt, tries, e.message);
      return e;
    } finally {
      t?.release(throttled);
    }
  }

  /** The request: always GET; a pre-authenticated download address gets no token. */
  private async init(resource: Resource, headers: Record<string, string>, opts: { redirect?: RequestRedirect; token?: boolean }): Promise<RequestInit> {
    const all = opts.token === false ? { ...this.plainHeaders(resource), ...headers } : await this.headers(resource, headers);
    return { method: "GET", headers: all, ...(opts.redirect ? { redirect: opts.redirect } : {}) };
  }

  private failed(what: string, attempt: number, tries: number, detail?: string): void {
    this.log(`${what} (try ${attempt + 1} of ${tries})${detail ? `: ${detail}` : ""}`);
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
    return { ...this.plainHeaders(resource), ...extra, Authorization: `Bearer ${await this.deps.token(resource)}` };
  }

  /** Headers without a token: for a pre-authenticated download address. */
  private plainHeaders(resource: Resource): Record<string, string> {
    const accept = resource === "sharepoint" ? "application/json;odata=nometadata" : "application/json";
    return { Accept: accept, ...(this.deps.userAgent ? { "User-Agent": this.deps.userAgent } : {}) };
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
