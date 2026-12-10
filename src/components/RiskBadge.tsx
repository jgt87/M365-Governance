import type { RiskLevel } from "../../shared/riskModel";
import { Icon } from "../styles/kit/react/Icon";
import { RISK_ICON, RISK_WORD } from "../lib/wording";

/** A risk level as a soft badge with an icon and a word: never colour alone (D-004). */
export function RiskBadge({ level }: { level: RiskLevel | null }) {
  if (!level) return <span className="kit-muted">None</span>;
  return (
    <span className={`kit-badge risk-badge risk-badge--${level}`}>
      <Icon name={RISK_ICON[level]} />
      {RISK_WORD[level]}
    </span>
  );
}

/** "Not readable" as its own state, never empty (D-005). */
export function UnreadableBadge() {
  return (
    <span className="kit-badge risk-badge risk-badge--unreadable">
      <Icon name="eye-off" />
      Not readable
    </span>
  );
}
