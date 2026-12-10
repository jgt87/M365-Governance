// Request guard for state-changing routes: exact loopback Origin/Host plus a custom header.
// A web page on another site can send a POST to 127.0.0.1, but it cannot set this header
// without a CORS preflight, which this server never answers.
export const APP_HEADER = "x-m365gov";

/** The only address the server binds (security rules: local servers). */
export const BIND_HOST = "127.0.0.1";

const LOOPBACK_HOSTS = new Set([BIND_HOST, "localhost", "[::1]"]);

/** True when the value is `http://<loopback>:<port>` exactly; anything else is refused. */
export function isLoopbackOrigin(origin: string | undefined, port: number): boolean {
  const u = parse(origin);
  if (!u) return false;
  // origin === u.origin refuses user info, paths and anything else the URL parser would drop.
  return u.protocol === "http:" && LOOPBACK_HOSTS.has(u.hostname) && u.port === String(port) && origin === u.origin;
}

function parse(value: string | undefined): URL | null {
  try {
    return value ? new URL(value) : null;
  } catch {
    return null;
  }
}

export function isLoopbackHost(host: string | undefined, port: number): boolean {
  if (!host) return false;
  return isLoopbackOrigin(`http://${host}`, port);
}

export interface GuardInput {
  method: string;
  origin: string | undefined;
  host: string | undefined;
  appHeader: string | undefined;
}

/** Null when the request may pass; otherwise the reason it is refused. */
export function refuseReason(req: GuardInput, ports: number[]): string | null {
  if (!ports.some((p) => isLoopbackHost(req.host, p))) return "Host is not this server.";
  if (req.method === "GET" || req.method === "HEAD") return null;
  if (req.appHeader !== "1") return "Missing application header.";
  if (!ports.some((p) => isLoopbackOrigin(req.origin, p))) return "Origin is not this server.";
  return null;
}
