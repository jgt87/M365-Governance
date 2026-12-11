// Fix actions (D-016): for each selected finding, what to change and, where a safe command exists,
// the PowerShell command that changes it. Each module maps its own finding kinds to fixes, in its
// own folder (shared/fixRegistry.ts lists them). Pure, no I/O: the dashboard builds the action list
// and the script from what the server already sends, and the tool never runs either.
import { toCsv } from "./csv";
import type { Finding } from "./findings";
import type { ModuleId, RiskLevel } from "./model";
import { MODULES, ruleFor } from "./registry";
import { RISK_COLUMN } from "./viewDefs";
import { RISK_WORD } from "./words";

/** One PowerShell command: its name (on the script's allow-list) and its named arguments, as text. */
export interface PsCommand {
  name: string;
  args: Record<string, string>;
}

/** What a module says for one finding: the change in words, and a command when one is safe. */
export interface Fix {
  change: string;
  command: PsCommand | null;
}

/** A module's fixes: total over its finding kinds, so a new kind does not compile without one. */
export interface ModuleFixes<B = unknown> {
  /** The item's address, written beside its name (a site address); null: it has none. */
  address(bundle: B): string | null;
  fix(finding: Finding, bundle: B): Fix;
}

/** One selected finding with its item, as the server sends them for the item panel. */
export interface FixInput {
  module: ModuleId;
  finding: Finding;
  itemTitle: string;
  /** The item's stored bundle; checked with the module's own schema before use. */
  bundle: unknown;
}

/** One line of the action list and one entry of the script. */
export interface Action {
  module: ModuleId;
  level: RiskLevel;
  item: string;
  address: string | null;
  finding: string;
  where: string;
  change: string;
  why: string;
  command: PsCommand | null;
}

/** The change for a finding of a module that has no fix table, or an item the module cannot read. */
export const REVIEW_CHANGE = "Review this finding by hand; there is no command for it.";

type Fixes = Record<ModuleId, ModuleFixes<never> | null>;

/** The fix of one finding: the module's own, or REVIEW_CHANGE when it has none for this item. */
function fixOf(fixes: Fixes, input: FixInput): { fix: Fix; address: string | null } {
  const table = fixes[input.module] as ModuleFixes<unknown> | null;
  const parsed = MODULES[input.module].bundleSchema.safeParse(input.bundle);
  if (!table || !parsed.success) return { fix: { change: REVIEW_CHANGE, command: null }, address: null };
  return { fix: table.fix(input.finding, parsed.data), address: table.address(parsed.data) };
}

/** The actions for the selected findings, in the order given. */
export function actionsFor(inputs: FixInput[], fixes: Fixes): Action[] {
  return inputs.map((input) => {
    const { fix, address } = fixOf(fixes, input);
    const rule = ruleFor(input.module, input.finding.kind);
    return {
      module: input.module,
      level: input.finding.level,
      item: input.itemTitle,
      address,
      finding: rule?.title ?? input.finding.kind,
      where: input.finding.target,
      change: fix.change,
      why: rule?.why ?? "",
      command: fix.command,
    };
  });
}

export const ACTION_LIST_HEADER = [RISK_COLUMN.label, "Module", "Object", "Address", "Finding", "Where", "What to change", "Why"];

/** The action list: one line per selected finding; cells pass the CSV formula guard. */
export function actionListCsv(actions: Action[]): string {
  return toCsv(
    ACTION_LIST_HEADER,
    actions.map((a) => [RISK_WORD[a.level], MODULES[a.module].title, a.item, a.address, a.finding, a.where || null, a.change, a.why]),
  );
}

/** A download name from a kind of file and a run id: letters, digits and dashes only. */
export function fixFileName(kind: "actions" | "fixes", runId: string, extension: "csv" | "ps1"): string {
  return `${kind}-${runId}`.replace(/[^A-Za-z0-9-]+/g, "-") + `.${extension}`;
}
