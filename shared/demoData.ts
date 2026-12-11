// What every module's demo tenant shares: the invented domain and seeded random numbers, so demo
// data is the same in every run. Every name is invented; addresses use the reserved `.example` domain.

export const DEMO_DOMAIN = "demo-tenant.example";

/** When the demo run started; every module's demo dates count back from it. */
export const DEMO_START = Date.parse("2026-12-01T09:00:00Z");

/** mulberry32: small seeded PRNG. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
