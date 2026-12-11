// One titled section of a settings tab, with an optional note under the title.
import type { ReactNode } from "react";

export function Section({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) {
  return (
    <section className="settings-section">
      <h3 className="settings-section__title">{title}</h3>
      {note ? <p className="kit-muted settings-section__note">{note}</p> : null}
      {children}
    </section>
  );
}
