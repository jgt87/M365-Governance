// Settings, Appearance: light or dark mode and the theme. This browser keeps them.
import { useState } from "react";
import { applyMode, applyPalette, MODE_WORD, MODES, PALETTE_WORD, PALETTES, storedMode, storedPalette, type Mode, type Palette } from "../../lib/appearance";
import { Segmented } from "../../styles/kit/react/Tabs";
import { Section } from "./Section";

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

export function Appearance() {
  const [mode, setMode] = useState<Mode>(storedMode);
  const [palette, setPalette] = useState<Palette>(storedPalette);
  return (
    <Section note="This browser keeps these settings." title="Appearance">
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
    </Section>
  );
}
