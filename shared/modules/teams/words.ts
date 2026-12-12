// Teams policies module wording, shown by the server (rows, CSV) and the dashboard. The status words
// are the tenant settings module's, so both baselines read the same.
import { AUTO_ADMIT_ALL, type AutoAdmit } from "./names";

export { STATUS_WORD, SWITCH_WORD, type SettingStatus } from "../tenant/words";

/** The module's title and its one view's title. */
export const TEAMS_TITLE = "Teams policies";

/** The one item: the Teams settings of the tenant. */
export const TEAMS_ITEM_TITLE = "Microsoft Teams";

/** What the item is, as a noun and as a column label: the tenant, as in the tenant settings module. */
export { TENANT_LABEL as TEAMS_LABEL, TENANT_NOUN as TEAMS_NOUN, SETTING_NOUN } from "../tenant/words";

/** Who bypasses the lobby, in the Teams admin center's words. */
export const LOBBY_WORD: Record<AutoAdmit, string> = {
  // The admin center uses the PowerShell name here.
  Everyone: AUTO_ADMIT_ALL,
  EveryoneInSameAndFederatedCompany: "People in my org and trusted orgs",
  EveryoneInCompany: "People in my org and guests",
  EveryoneInCompanyExcludingGuests: "People in my org",
  InvitedUsers: "People who were invited",
  OrganizerOnly: "Only organizers and co-organizers",
};

/** The run note when a Teams PowerShell read fails; the reason follows. */
export const PS_UNREADABLE_NOTE = "Teams policies from PowerShell not readable; the settings of this command show Not readable:";
