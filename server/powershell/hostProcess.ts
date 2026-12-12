// One PowerShell process that runs psHost.ps1: requests go in one JSON line each on standard input,
// replies come back one JSON line each on standard output, checked with a schema. Lines that are not
// a reply (a module's banner) and replies with an unknown id are ignored; standard error is read and
// dropped, so sign-in output never reaches a log. One request runs at a time; each has a time limit,
// and a request that passes it ends the process, which may hang in a sign-in window.
import { createInterface } from "node:readline";
import { z } from "zod";
import { PsError } from "./types";

/** The parts of a child process the session uses; tests pass a fake. */
export interface PsChild {
  stdin: { write(text: string): boolean; on(event: "error", listener: (err: Error) => void): unknown };
  stdout: NodeJS.ReadableStream;
  stderr: NodeJS.ReadableStream;
  on(event: "error", listener: (err: Error) => void): unknown;
  on(event: "exit", listener: (code: number | null) => void): unknown;
  kill(): boolean;
}

export type PsRequest =
  | { op: "connect"; module: string; args: Record<string, unknown> }
  | { op: "disconnect"; module: string }
  | { op: "modules" }
  | { op: "get"; command: string; args: Record<string, unknown> };

const replySchema = z.object({
  id: z.number().int().nonnegative(),
  ok: z.boolean(),
  data: z.unknown().optional(),
  error: z.string().max(4000).nullable().optional(),
});
type Reply = z.infer<typeof replySchema>;

/** The id of the line the script writes when it is ready for requests. */
const READY_ID = 0;
const REFUSED = "refused: ";

/** A reply line, or null for any other output. */
export function parseReply(line: string): Reply | null {
  const text = line.trim();
  if (!text.startsWith("{")) return null;
  try {
    const p = replySchema.safeParse(JSON.parse(text));
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}

/** JSON in plain ASCII: the script reads it the same in any code page. Strings stay data. */
export function asciiJson(value: unknown): string {
  return JSON.stringify(value).replace(/[\u0080-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}

function errorOf(reply: Reply): PsError {
  const text = reply.error ?? "PowerShell reported an error.";
  return text.startsWith(REFUSED) ? new PsError("refused", text.slice(REFUSED.length)) : new PsError("failed", text);
}

interface Pending {
  resolve: (data: unknown) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class HostProcess {
  private nextId = READY_ID + 1;
  private readonly pending = new Map<number, Pending>();
  private queue: Promise<unknown> = Promise.resolve();
  private closedWhy: string | null = null;
  private exitWhy: string | null = null;
  private outputEnded = false;
  ready = false;

  constructor(
    private readonly child: PsChild,
    private readonly onClose: (why: string) => void,
  ) {
    const lines = createInterface({ input: child.stdout });
    lines.on("line", (l) => this.onLine(l));
    // The exit closes the session only after the last output line is read: that line may say why.
    lines.on("close", () => {
      this.outputEnded = true;
      if (this.exitWhy) this.close(this.exitWhy);
    });
    child.stderr.resume();
    // A write to a process that has ended fails here; the exit or error event says why.
    child.stdin.on("error", () => undefined);
    child.on("error", (err) => this.close(`PowerShell could not start or stopped: ${err.message}`));
    child.on("exit", (code) => {
      this.exitWhy = `PowerShell stopped (exit code ${code ?? "none"}).`;
      if (this.outputEnded) this.close(this.exitWhy);
    });
  }

  get closed(): boolean {
    return this.closedWhy !== null;
  }

  /** Sends a request after the ones before it end; resolves with the reply's data. */
  request(body: PsRequest, timeoutMs: number): Promise<unknown> {
    const run = () => this.send(body, timeoutMs);
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => undefined);
    return p;
  }

  /** Ends the process. */
  stop(why = "PowerShell was stopped."): void {
    this.close(why);
    try {
      this.child.kill();
    } catch {
      // Already gone.
    }
  }

  private send(body: PsRequest, timeoutMs: number): Promise<unknown> {
    if (this.closedWhy) return Promise.reject(new PsError("failed", this.closedWhy));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new PsError("failed", `PowerShell did not answer within ${Math.round(timeoutMs / 1000)} seconds.`));
        this.stop("PowerShell did not answer in time and was stopped.");
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(`${asciiJson({ id, ...body })}\n`);
    });
  }

  private onLine(line: string): void {
    const reply = parseReply(line);
    if (!reply) return;
    if (reply.id === READY_ID) {
      // ok false: the script cannot run here (Constrained Language mode) and says why.
      if (reply.ok) this.ready = true;
      else this.close(errorOf(reply).message);
      return;
    }
    const p = this.pending.get(reply.id);
    if (!p) return;
    this.pending.delete(reply.id);
    clearTimeout(p.timer);
    if (reply.ok) p.resolve(reply.data ?? null);
    else p.reject(errorOf(reply));
  }

  private close(why: string): void {
    if (this.closedWhy) return;
    this.closedWhy = why;
    for (const p of this.pending.values()) {
      clearTimeout(p.timer);
      p.reject(new PsError("failed", why));
    }
    this.pending.clear();
    this.onClose(why);
  }
}
