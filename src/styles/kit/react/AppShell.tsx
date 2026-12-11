/**
 * UI kit component for React projects: renders the kit's markup (styles/kit/kit.css), needs only React.
 * The kit-shell of kit.js's data-kit-shell-menu: band header, side navigation, main part.
 * Icons it draws: menu, chevron-down (the project's icon list must hold them).
 */
import { type MouseEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon";

export interface ShellLink {
  href: string;
  label: string;
  current?: boolean;
  icon?: ReactNode;
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** Section heading the link sits under; links of one section are consecutive. None: above all sections. */
  section?: string;
  /** The section's icon, from the section's first link: give every section one, or none. */
  sectionIcon?: ReactNode;
  /** Smaller heading inside the section; links of one subsection are consecutive. */
  subsection?: string;
}

export interface NavSection {
  name: string | undefined;
  icon?: ReactNode;
  parts: { name: string | undefined; links: ShellLink[] }[];
}

/** Groups consecutive links by section, then by subsection, keeping their order. */
export function navSections(links: ShellLink[]): NavSection[] {
  const out: NavSection[] = [];
  for (const l of links) {
    let s = out[out.length - 1];
    if (!s || s.name !== l.section) out.push((s = { name: l.section, icon: l.sectionIcon, parts: [] }));
    let p = s.parts[s.parts.length - 1];
    if (!p || p.name !== l.subsection) s.parts.push((p = { name: l.subsection, links: [] }));
    p.links.push(l);
  }
  return out;
}

/**
 * An app with sections: the band header (title, then actions such as ThemeToggle), the navigation at the
 * side (behind a menu button on a narrow screen: a link or Escape closes it) and the main part. Links
 * with a section go under a heading that folds them; a subsection adds a smaller heading inside it.
 * navFooter (a settings button, the signed-in account) sits at the end of the navigation and stays
 * in view at the bottom of the window.
 */
export function AppShell({ title, links, actions, children, navLabel = "Sections", mainId = "main", navFooter }: { title: ReactNode; links: ShellLink[]; actions?: ReactNode; children: ReactNode; navLabel?: string; mainId?: string; navFooter?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const navId = useId();
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);
  const pick = () => setOpen(false);
  return (
    <div className="kit-shell">
      <a className="kit-skip" href={"#" + mainId}>
        Skip to content
      </a>
      <header className="kit-header kit-header--band">
        <div className="kit-container">
          <p className="kit-header__title">{title}</p>
          <div className="kit-row">
            {actions}
            <button aria-controls={navId} aria-expanded={open} aria-label="Menu" className="kit-btn kit-btn--ghost kit-btn--icon kit-shell__menu" onClick={() => setOpen((o) => !o)} ref={button} type="button">
              <Icon name="menu" />
            </button>
          </div>
        </div>
      </header>
      <nav aria-label={navLabel} className={"kit-shell__nav kit-nav" + (open ? " is-open" : "")} id={navId}>
        {navSections(links).map((s, i) =>
          s.name === undefined ? <NavLinks key={"top" + i} links={s.parts.flatMap((p) => p.links)} onPick={pick} /> : <ShellSection key={s.name} onPick={pick} section={s} />,
        )}
        {navFooter ? <div className="kit-shell__nav-foot">{navFooter}</div> : null}
      </nav>
      <main className="kit-shell__main kit-container" id={mainId} tabIndex={-1}>
        {children}
      </main>
    </div>
  );
}

function NavLinks({ links, onPick }: { links: ShellLink[]; onPick: () => void }) {
  return (
    <>
      {links.map((l) => (
        <a
          aria-current={l.current ? "page" : undefined}
          className="kit-nav__item"
          href={l.href}
          key={l.href}
          onClick={(e) => {
            onPick();
            l.onClick?.(e);
          }}
        >
          {l.icon}
          {l.label}
        </a>
      ))}
    </>
  );
}

/** One section: a heading button that folds and opens its links. */
function ShellSection({ section, onPick }: { section: NavSection; onPick: () => void }) {
  const [folded, setFolded] = useState(false);
  const id = useId();
  const shown = !folded;
  return (
    <div aria-labelledby={id} className="kit-nav__section" role="group">
      <button aria-controls={id + "-links"} aria-expanded={shown} className="kit-nav__heading" id={id} onClick={() => setFolded((f) => !f)} type="button">
        {section.icon}
        {section.name}
        <span className="kit-nav__chevron">
          <Icon name="chevron-down" />
        </span>
      </button>
      <div className="kit-nav__links" hidden={!shown} id={id + "-links"}>
        {section.parts.map((p, i) => (
          <div className="kit-nav__part" key={p.name ?? "part" + i}>
            {p.name === undefined ? null : <p className="kit-nav__subheading">{p.name}</p>}
            <NavLinks links={p.links} onPick={onPick} />
          </div>
        ))}
      </div>
    </div>
  );
}
