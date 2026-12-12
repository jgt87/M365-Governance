// Settings: a button at the bottom of the side menu that opens the Settings window, with a tab per
// part: Appearance (this browser), Tenant (name and ID, D-027), Modules (what a run reads), App registration (the sign-in,
// D-023), PowerShell (its session, D-026) and Storage price (the cost estimate of the Storage view). The window and its
// tabs live in settings/.
import { useState } from "react";
import type { ServerStatus } from "../lib/api";
import type { IconName } from "../lib/icons";
import { Icon } from "../styles/kit/react/Icon";
import { Appearance } from "./settings/Appearance";
import { AppRegistration } from "./settings/AppRegistration";
import { Modules } from "./settings/Modules";
import { PowerShell } from "./settings/PowerShell";
import { SettingsWindow, type WindowTab } from "./settings/SettingsWindow";
import { StoragePrice } from "./settings/StoragePrice";
import { Tenant, TENANT_TAB } from "./settings/Tenant";

// design: "package" stands in for a storage or price icon until one is added to src/lib/icons.ts.
const STORAGE_PRICE_ICON: IconName = "hard-drive";
// design: "log-in" stands in for a terminal icon until "square-terminal" is added to src/lib/icons.ts.
const POWERSHELL_ICON: IconName = "square-terminal";

export function Settings({ status, onChanged }: { status: ServerStatus | null; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const tabs: WindowTab[] = [
    { id: "appearance", label: "Appearance", icon: "palette", body: <Appearance /> },
    { id: "tenant-setting", label: TENANT_TAB, icon: "building-2", body: <Tenant onChanged={onChanged} status={status} /> },
    { id: "modules", label: "Modules", icon: "blocks", body: <Modules onChanged={onChanged} status={status} /> },
    { id: "app", label: "App registration", icon: "key-round", body: <AppRegistration onChanged={onChanged} status={status} /> },
    { id: "powershell", label: "PowerShell", icon: POWERSHELL_ICON, body: <PowerShell status={status} /> },
    { id: "storage", label: "Storage price", icon: STORAGE_PRICE_ICON, body: <StoragePrice /> },
  ];
  return (
    <>
      <button aria-expanded={open} aria-haspopup="dialog" className="kit-nav__item settings__button" onClick={() => setOpen(true)} type="button">
        <Icon name="settings" />
        Settings
      </button>
      <SettingsWindow foot={`Version ${__APP_VERSION__}`} onClose={() => setOpen(false)} open={open} tabs={tabs} title="Settings" />
    </>
  );
}
