import { describe, expect, it } from "vitest";
import { Throttle } from "./throttle";

/** A fake clock that the throttle's sleep moves forward, so a pause ends without real time. */
function fakeTime() {
  let clock = 0;
  return { now: () => clock, sleep: async (ms: number) => { clock += ms; } };
}

describe("Throttle", () => {
  it("lets no more than the limit run at once", async () => {
    const t = new Throttle({ start: 2 });
    let running = 0;
    let most = 0;
    await Promise.all(
      Array.from({ length: 10 }, async () => {
        await t.acquire();
        running++;
        most = Math.max(most, running);
        await Promise.resolve();
        running--;
        t.release(null);
      }),
    );
    expect(most).toBe(2);
  });

  it("halves on a throttle answer and grows back after good answers", async () => {
    const t = new Throttle({ start: 8, growAfter: 3, ...fakeTime() });
    await t.acquire();
    t.release(1000);
    expect(t.capacity).toBe(4);
    for (let i = 0; i < 3; i++) {
      await t.acquire();
      t.release(null);
    }
    expect(t.capacity).toBe(5);
  });

  it("makes every worker wait for the pause Microsoft asks for", async () => {
    let clock = 0;
    const waits: number[] = [];
    const t = new Throttle({ now: () => clock, sleep: async (ms) => { waits.push(ms); clock += ms; } });
    await t.acquire();
    t.release(30_000);
    await t.acquire();
    expect(waits).toEqual([30_000]);
    t.release(null);
  });

  it("never goes below the minimum", async () => {
    const t = new Throttle({ start: 1, ...fakeTime() });
    await t.acquire();
    t.release(10);
    expect(t.capacity).toBe(1);
  });
});
