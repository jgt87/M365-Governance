// Settings: a button at the bottom of the side menu that opens a side panel with the appearance
// choices. design: a side panel (Drawer), not a popover: the kit Popover opens downward only, and
// this button sits at the bottom of the window.
import { useState } from "react";
import { applyMode, applyPalette, MODE_WORD, MODES, PALETTE_WORD, PALETTES, storedMode, storedPalette, type Mode, type Palette } from "../lib/appearance";
import { Drawer } from "../styles/kit/react/Drawer";
import { Icon } from "../styles/kit/react/Icon";
import { Segmented } from "../styles/kit/react/Tabs";

/** One setting: its title on the left, a sliding switch on the right of the same row, a hint below. */
function Choice<T extends string>({ label, hint, options, words, value, onPick }: { label: string; hint: string; options: readonly T[]; words: Record<T, string>; value: T; onPick: (v: T) => void }) {
  return (
    <div className="settings__group">
      <div className="settings__row">
        <p className="settings__label">{label}</p>
        <Segmented label={label} onChange={(i) => onPick(options[i]!)} options={options.map((o) => words[o])} value={options.indexOf(value)} />
      </div>
      <p className="kit-muted settings__hint">{hint}</p>
    </div>
  );
}

function Appearance() {
  const [mode, setMode] = useState<Mode>(storedMode);
  const [palette, setPalette] = useState<Palette>(storedPalette);
  return (
    <>
      <Choice
        hint="System follows the light or dark setting of this computer."
        label="Mode"
        onPick={(m) => { applyMode(m); setMode(m); }}
        options={MODES}
        value={mode}
        words={MODE_WORD}
      />
      <Choice
        hint="The colours of the dashboard. Risk colours stay the same."
        label="Theme"
        onPick={(p) => { applyPalette(p); setPalette(p); }}
        options={PALETTES}
        value={palette}
        words={PALETTE_WORD}
      />
      <p className="kit-muted settings__hint">This browser keeps these settings.</p>
    </>
  );
}

export function Settings() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button aria-expanded={open} className="kit-nav__item settings__button" onClick={() => setOpen(true)} type="button">
        <Icon name="settings" />
        Settings
      </button>
      <Drawer onClose={() => setOpen(false)} open={open} title="Settings">
        {open ? <Appearance /> : null}
      </Drawer>
    </>
  );
}
