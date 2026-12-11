import type { RequestFailure, Requests } from "../../shared/model";
import { formatCount, formatDateTime } from "../lib/format";
import { FAILURE_WORDS, failureKind, moreKindsText, NOUN_REQUEST, requestsLine, statusText } from "../lib/requestWording";

const OUTCOME_TEXT: Record<RequestFailure["outcome"], string> = { failed: "ended in an error", retried: "worked after a retry" };

/** One kind of failed request: status, place, count, and the likely cause and fix. */
function Failure({ f }: { f: RequestFailure }) {
  const words = FAILURE_WORDS[failureKind(f.status)];
  return (
    <li className="request-failures__item">
      <p className="request-failures__head">
        <span className="request-failures__status">{statusText(f)}</span> <code className="request-failures__place">{f.place}</code>
      </p>
      <p className="request-failures__meta">
        {formatCount(f.requests, NOUN_REQUEST)} {OUTCOME_TEXT[f.outcome]}, last at {formatDateTime(f.lastAt)}. {f.message}
      </p>
      <p>{words.cause} {words.fix}</p>
    </li>
  );
}

/**
 * The failed requests of a run, under the coverage lines: one line, and the list behind a native
 * disclosure (plain, no animation: commonshared el-disclosure). Nothing when no request failed.
 */
export function RequestFailures({ requests }: { requests: Requests }) {
  const line = requestsLine(requests);
  if (!line) return null;
  const more = moreKindsText(requests);
  return (
    <details className="request-failures">
      <summary>{line} Show the requests</summary>
      <ul className="request-failures__list">
        {requests.top.map((f) => <Failure f={f} key={`${f.status}|${f.place}|${f.outcome}`} />)}
      </ul>
      {more ? <p className="request-failures__meta">{more}</p> : null}
    </details>
  );
}
