// Item sections: extra facts a module gives for one item, as groups a person opens one at a time
// (SharePoint: per file type, the files that cannot take a label). The dashboard's item panel and
// the item report show them the same way, as <details> rows that need no script.
import { formatCount, formatNumber } from "./format";

/** One cell: text, and a link when the value is an https address. */
export interface SectionCell {
  text: string;
  href: string | null;
}

/** One group: its label, how many it holds in all, and the rows the run kept (maybe fewer). */
export interface SectionGroup {
  label: string;
  count: number;
  rows: SectionCell[][];
}

export interface ItemSection {
  title: string;
  /** One or two sentences under the title. */
  intro: string;
  /** What a group counts, singular: "file". */
  noun: string;
  columns: readonly string[];
  groups: SectionGroup[];
}

/** An address as a link only when it is https (security rules: URLs in href). */
export function safeHref(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}

/** "3 files", or "3 files, the newest 2 listed" when the run kept some but fewer rows. */
export function groupSummary(g: SectionGroup, noun: string): string {
  const total = formatCount(g.count, noun);
  return g.rows.length > 0 && g.rows.length < g.count ? `${total}, the newest ${formatNumber(g.rows.length)} listed` : total;
}
