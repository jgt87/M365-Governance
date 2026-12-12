// The fix tables per module (D-016), total over ModuleId: null for a module without one yet, whose
// findings go into the action list as "review by hand" and into the script as a comment only.
import type { ModuleFixes } from "./fixes";
import type { ModuleId } from "./model";
import { SP_FIXES } from "./modules/sharepoint/fixes";

export const MODULE_FIXES: Record<ModuleId, ModuleFixes<never> | null> = {
  sharepoint: SP_FIXES as ModuleFixes<never>,
  licenses: null,
  guests: null,
  groups: null,
  onedrive: null,
  teams: null,
  tenant: null,
};
