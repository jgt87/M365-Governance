// The words for a run's failed requests: the banner line, and a cause and a fix per kind of status.
// Pure; one home for these texts (code rules: labels live in one home per feature).
import type { RequestFailure, Requests } from "../../shared/model";
import { formatCount, formatNumber } from "./format";

export type FailureKind = "access" | "missing" | "busy" | "fault" | "network" | "other";

/** What a status most likely means, and what to do. Worded as likely: the tool sees the status only. */
export const FAILURE_WORDS: Record<FailureKind, { cause: string; fix: string }> = {
  access: { cause: "The account or the app may not have the permission.", fix: "Check the admin role of the account. In Settings, App registration, connect your own app registration." },
  missing: { cause: "The item may be gone, or the account cannot see it.", fix: "No action is needed if the item was deleted during the run." },
  busy: { cause: "Microsoft is busy or limits the number of requests.", fix: "Start the run again later. A retried request needs no action." },
  fault: { cause: "A fault at Microsoft.", fix: "Check Service health in the Microsoft 365 admin center, then start the run again later." },
  network: { cause: "No answer came: the network or a proxy may have stopped the request.", fix: "Check the network connection of this computer, then start the run again." },
  other: { cause: "An answer that the tool does not expect.", fix: "Start the run again. If it stays, send the status and the place to the maintainer." },
};

/** The kind of a status; null is "no answer". */
export function failureKind(status: number | null): FailureKind {
  if (status === null) return "network";
  if (status === 401 || status === 403) return "access";
  if (status === 404) return "missing";
  if (status === 429 || status === 503) return "busy";
  return status >= 500 ? "fault" : "other";
}

/** formatCount adds the plural. */
export const NOUN_REQUEST = "request";

/** The banner line: "3 requests failed, 1 retried." or null when there is nothing to say. */
export function requestsLine(r: Requests): string | null {
  const parts: string[] = [];
  if (r.failed) parts.push(`${formatCount(r.failed, NOUN_REQUEST)} failed`);
  if (r.retried) parts.push(r.failed ? `${formatNumber(r.retried)} retried` : `${formatCount(r.retried, NOUN_REQUEST)} retried`);
  return parts.length ? `${parts.join(", ")}.` : null;
}

/** The status as text: "403" or "No answer". */
export const statusText = (f: Pick<RequestFailure, "status">): string => (f.status === null ? "No answer" : String(f.status));

/** The line under the list when it shows fewer kinds than there are. */
export function moreKindsText(r: Requests): string | null {
  const rest = r.kinds - r.top.length;
  return rest > 0 ? `${formatNumber(rest)} more kinds of request are not listed.` : null;
}
