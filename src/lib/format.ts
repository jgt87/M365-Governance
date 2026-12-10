/** Pure helpers live in src/lib so they can be unit-tested without a DOM. */
export function formatCount(n: number, noun: string): string {
  if (!Number.isFinite(n) || n < 0) throw new RangeError(`invalid count: ${n}`);
  return `${n} ${noun}${n === 1 ? "" : "s"}`;
}
