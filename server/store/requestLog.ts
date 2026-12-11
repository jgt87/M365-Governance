// The failed requests of one collection run, written to its run file. A run asks Graph for its
// settings before the run file exists (prepare), so events wait here until attach().
import type { RequestEvent } from "../graph/client";
import { requestPlace } from "../graph/requestPlace";
import type { RunDb } from "./runDb";

type Sink = Pick<RunDb, "addRequest">;

export class RequestLog {
  private run: Sink | null = null;
  private readonly waiting: RequestEvent[] = [];

  constructor(private readonly now: () => Date = () => new Date()) {}

  /** For ClientDeps.onRequest. */
  readonly record = (e: RequestEvent): void => {
    if (this.run) this.write(this.run, e);
    else this.waiting.push(e);
  };

  /** Writes what waited, and every later event, to this run. */
  attach(run: Sink): void {
    this.run = run;
    for (const e of this.waiting.splice(0)) this.write(run, e);
  }

  private write(run: Sink, e: RequestEvent): void {
    run.addRequest({ status: e.status, place: requestPlace(e.url, e.download), outcome: e.outcome, tries: e.tries, lastAt: this.now().toISOString(), message: e.message });
  }
}
