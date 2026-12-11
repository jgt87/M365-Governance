// Settings: a button at the bottom of the side menu that opens the Settings window, with a tab per
// part: Appearance (this browser) and App registration (the sign-in, D-023). The window and its
// tabs live in settings/.
import { useState } from "react";
import type { ServerStatus } from "../lib/api";
import { Icon } from "../styles/kit/react/Icon";
import { Appearance } from "./settings/Appearance";
import { AppRegistration } from "./settings/AppRegistration";
import { SettingsWindow, type WindowTab } from "./settings/SettingsWindow";

export function Settings({ status, onChanged }: { status: ServerStatus | null; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const tabs: WindowTab[] = [
    { id: "appearance", label: "Appearance", icon: "palette", body: <Appearance /> },
    { id: "app", label: "App registration", icon: "key-round", body: <AppRegistration onChanged={onChanged} status={status} /> },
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
