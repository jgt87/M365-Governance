// UI-only wording; the wording the server also uses lives in shared/words.ts. A module's own
// wording lives in its folder (shared/modules/<id>/words.ts, src/modules/<id>/).
import type { RiskLevel } from "../../shared/model";
import type { IconName } from "./icons";

export { NO_VALUE, NOUN, READABILITY_WORD, RISK_WORD } from "../../shared/words";

export const RISK_ICON: Record<RiskLevel, IconName> = { high: "shield-alert", medium: "triangle-alert", low: "circle-minus" };

/** The icon of every "scan sites" action: the panel, its button and "Scan this site again". */
export const SCAN_ICON: IconName = "scan-search";

