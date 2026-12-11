// Offline fetch for tests: each URL has a queue of responses, used in order.
export interface FakeResponse {
  status: number;
  body?: unknown;
  /** A plain text body (a CSV file), sent as is. */
  text?: string;
  headers?: Record<string, string>;
}

export function fakeFetch(routes: Record<string, FakeResponse[]>) {
  const calls: { url: string; method: string; auth: string | undefined }[] = [];
  const queues = new Map(Object.entries(routes).map(([k, v]) => [k, [...v]]));
  const impl = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, method: init?.method ?? "GET", auth: headers.Authorization });
    const next = queues.get(url)?.shift();
    if (!next) return new Response(JSON.stringify({ error: { message: `no fake for ${url}` } }), { status: 404 });
    const text = next.text ?? (next.body === undefined ? "" : JSON.stringify(next.body));
    return new Response(text, { status: next.status, headers: next.headers });
  };
  return { fetch: impl as typeof fetch, calls };
}
