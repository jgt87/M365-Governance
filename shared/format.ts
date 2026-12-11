// How numbers, dates and sizes are written, for the dashboard and for files the server writes
// (the site report). Pure; one Intl helper per kind. The dashboard imports them through src/lib/format.ts.
import { NO_VALUE } from "./words";

export function formatCount(n: number, noun: string): string {
  if (!Number.isFinite(n) || n < 0) throw new RangeError(`invalid count: ${n}`);
  return `${formatNumber(n)} ${noun}${n === 1 ? "" : "s"}`;
}

const LOCALE = "en-GB";
const numberFmt = new Intl.NumberFormat(LOCALE);
const dateFmt = new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const DATE_TIME: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
const dateTimeFmt = new Intl.DateTimeFormat(LOCALE, DATE_TIME);

export function formatNumber(n: number | null | undefined): string {
  return n === null || n === undefined ? NO_VALUE : numberFmt.format(n);
}

/** A date (YYYY-MM-DD or ISO) as "1 Dec 2026"; dates are shown in UTC so they never shift a day. */
export function formatDate(value: string | null | undefined): string {
  if (!value) return NO_VALUE;
  const t = Date.parse(value);
  return Number.isNaN(t) ? NO_VALUE : dateFmt.format(t);
}

/** A moment in the viewer's own time zone, for run start and end. */
export function formatDateTime(value: string | null | undefined, timeZone?: string): string {
  if (!value) return NO_VALUE;
  const t = Date.parse(value);
  if (Number.isNaN(t)) return NO_VALUE;
  return timeZone ? new Intl.DateTimeFormat(LOCALE, { ...DATE_TIME, timeZone }).format(t) : dateTimeFmt.format(t);
}

const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return NO_VALUE;
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < UNITS.length - 1) {
    v /= 1024;
    i++;
  }
  // A no-break space keeps "1.5 KB" on one line in a narrow column.
  return `${v >= 10 || i === 0 ? Math.round(v) : v.toFixed(1)}\u00A0${UNITS[i]}`;
}

export function formatPercent(part: number, whole: number): string {
  if (whole <= 0) return NO_VALUE;
  return `${Math.round((part / whole) * 100)}%`;
}
