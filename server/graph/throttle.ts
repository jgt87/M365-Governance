// One gate for every request of a run (D-007). When Microsoft answers 429 or 503, all workers
// wait together for the time it asks, and fewer requests run at once; after a stretch of good
// answers one more may run again (additive increase, multiplicative decrease).

export interface ThrottleOptions {
  start?: number;
  min?: number;
  max?: number;
  /** Good answers in a row before one more request may run at once. */
  growAfter?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

export class Throttle {
  private limit: number;
  private active = 0;
  private good = 0;
  private pauseUntil = 0;
  private readonly waiting: (() => void)[] = [];
  private readonly o: Required<ThrottleOptions>;

  constructor(options: ThrottleOptions = {}) {
    this.o = {
      start: 4, min: 1, max: 12, growAfter: 25, now: Date.now,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      ...options,
    };
    this.limit = this.o.start;
  }

  /** Requests that may run at once now. */
  get capacity(): number {
    return this.limit;
  }

  /** Waits for a free place and for the end of a pause. */
  async acquire(): Promise<void> {
    for (;;) {
      const wait = this.pauseUntil - this.o.now();
      if (wait > 0) {
        await this.o.sleep(wait);
        continue;
      }
      if (this.active < this.limit) {
        this.active++;
        return;
      }
      await new Promise<void>((r) => this.waiting.push(r));
    }
  }

  /** Frees the place; `throttledMs` is the wait Microsoft asked for, when it throttled. */
  release(throttledMs: number | null): void {
    this.active--;
    if (throttledMs === null) this.onGood();
    else this.onThrottled(throttledMs);
    this.wake();
  }

  private onGood(): void {
    if (++this.good < this.o.growAfter) return;
    this.good = 0;
    this.limit = Math.min(this.o.max, this.limit + 1);
  }

  private onThrottled(ms: number): void {
    this.good = 0;
    this.limit = Math.max(this.o.min, Math.floor(this.limit / 2));
    this.pauseUntil = Math.max(this.pauseUntil, this.o.now() + ms);
  }

  private wake(): void {
    const free = this.limit - this.active;
    for (let i = 0; i < free && this.waiting.length; i++) this.waiting.shift()!();
  }
}
