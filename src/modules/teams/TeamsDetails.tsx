// Teams policies in the dashboard: the view icon and the facts of the item in the item panel: each
// setting with its value and how it compares with the baseline, as the table shows them.
import { BASELINE } from "../../../shared/modules/teams/baseline";
import { teamsBundleSchema, type TeamsBundle } from "../../../shared/modules/teams/model";
import { settingStates } from "../../../shared/modules/teams/rules";
import { TEAMS_VIEWS } from "../../../shared/modules/teams/views";
import { STATUS_WORD, TEAMS_TITLE } from "../../../shared/modules/teams/words";
import { SCANNED_KEY } from "../../../shared/viewDefs";
import { Fact } from "../../components/Facts";
import { formatDateTime } from "../../lib/format";
import { NO_VALUE } from "../../lib/wording";
import { licensesUi } from "../licenses/LicenseDetails";
import type { ItemProps, ModuleUi } from "../moduleUi";

const READ_AT = TEAMS_VIEWS.policies.columns.find((c) => c.key === SCANNED_KEY)!.label;

function TeamsDetails({ bundle, scannedAt }: ItemProps<TeamsBundle>) {
  return (
    <dl className="kit-dl">
      {settingStates(bundle.teams).map((s) => (
        <Fact key={s.key} label={BASELINE[s.key].setting}>
          {s.value === null ? STATUS_WORD[s.status] : `${s.value} (${STATUS_WORD[s.status]})`}
        </Fact>
      ))}
      <Fact label={READ_AT}>{scannedAt ? formatDateTime(scannedAt) : NO_VALUE}</Fact>
    </dl>
  );
}

export const teamsUi: ModuleUi<TeamsBundle> = {
  icon: "settings",
  about: "The Teams policies of the tenant, such as guest and external access, the meeting lobby and recordings, against a recommended baseline. Needs PowerShell (Microsoft Teams).",
  viewIcons: { policies: "settings" },
  // Teams policies belong to the whole tenant, as licenses and tenant settings do.
  section: licensesUi.section,
  viewSections: { policies: TEAMS_TITLE },
  parse: (b) => teamsBundleSchema.parse(b),
  title: (b) => b.teams.title,
  Details: TeamsDetails,
};
