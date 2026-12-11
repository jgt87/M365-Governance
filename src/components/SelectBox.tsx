// A row's or a header's check box for picking findings (el-checkbox, el-table): native, mixed
// (indeterminate) for a partial pick. The label around it is the 24 px target; a click on it does not
// reach the row, whose own click opens or expands.
import { useEffect, useRef } from "react";
import type { CheckState } from "../lib/findingSelection";

export function SelectBox({ state, label, busy, onChange }: { state: CheckState; label: string; busy?: boolean; onChange: (on: boolean) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "some";
  }, [state]);
  return (
    <label className="fix-select" onClick={(e) => e.stopPropagation()}>
      <input
        aria-busy={busy || undefined}
        aria-disabled={busy || undefined}
        aria-label={label}
        checked={state === "all"}
        onChange={(e) => !busy && onChange(e.target.checked)}
        ref={ref}
        type="checkbox"
      />
    </label>
  );
}
