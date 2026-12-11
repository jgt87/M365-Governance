// UI-only wording; the wording the server also uses lives in shared/words.ts. A module's own
// wording lives in its folder (shared/modules/<id>/words.ts, src/modules/<id>/).
import type { RiskLevel } from "../../shared/model";
import type { IconName } from "./icons";

export { NO_VALUE, NOUN, READABILITY_WORD, RISK_WORD, SCANNED_EARLIER } from "../../shared/words";

export const RISK_ICON: Record<RiskLevel, IconName> = { high: "shield-alert", medium: "triangle-alert", low: "circle-minus" };

/** The icon of every "scan sites" action: the panel, its button and "Scan this site again". */
export const SCAN_ICON: IconName = "scan-search";
/** The icon of a link that downloads a file (CSV export, item report). */
export const DOWNLOAD_ICON: IconName = "download";
/** The icon after a link that opens in a new tab (site address, folder of a listed file). */
export const EXTERNAL_LINK_ICON: IconName = "external-link";

/** The tooltip of SCANNED_EARLIER beside a scan time in a table. */
/** The tooltip of an item report link. */
export const REPORT_HINT = "One HTML file with this run's findings for the owner. Put it in the site's Site Pages, readable by the owners only, or send it.";
export const SCANNED_EARLIER_HINT = "No activity since this scan, so this run kept its results.";

