// One label and value of a fact list (el-metadata-list): a div around dt + dd, and an empty value
// drawn as a dash that a screen reader reads as "Not set" (the element check, 2026-12-11).
import type { ReactNode } from "react";
import { NO_VALUE } from "../lib/wording";

export const NOT_SET = "Not set";

export function Fact({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd className={className}>
        {children === NO_VALUE ? (
          <>
            <span aria-hidden="true">{NO_VALUE}</span>
            <span className="kit-sr-only">{NOT_SET}</span>
          </>
        ) : (
          children
        )}
      </dd>
    </div>
  );
}
