// The Settings window: a modal window with a title bar to drag, an X to close, a tab rail on the
// left, one scroll area on the right and a grip along the bottom edge to change the height (Up and
// Down on the grip too).
// design: a native <dialog> (showModal: Esc, trapped Tab, focus back to the opener, inert page)
// placed by fixed coordinates, because the kit Dialog is a fixed centred box and this window is
// moved and resized (docs/21 §5 names this case). On a phone width it fills the screen.
import { type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { fit, initialRect, isNarrow, keyResize, moved, persistRect, resized, resizedHeight, storedRect, type Rect, type Viewport } from "../../lib/settingsWindow";
import { Icon } from "../../styles/kit/react/Icon";

const viewport = (): Viewport => ({ w: window.innerWidth, h: window.innerHeight });

/** Place and size, kept inside the browser window and remembered by this browser. */
function useWindowRect(open: boolean) {
  const [rect, setRect] = useState<Rect>(() => fit(storedRect() ?? initialRect(viewport()), viewport()));
  const [narrow, setNarrow] = useState(() => isNarrow(viewport()));
  useLayoutEffect(() => {
    if (!open) return;
    const on = () => {
      setNarrow(isNarrow(viewport()));
      setRect((r) => fit(r, viewport()));
    };
    on();
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [open]);
  return { rect, setRect, narrow };
}

/** A pointer drag from a start rect: move or resize, with the pointer captured until release. */
function useRectDrag(rect: Rect, setRect: (r: Rect) => void, change: (start: Rect, dx: number, dy: number, v: Viewport) => Rect) {
  const start = useRef<{ x: number; y: number; rect: Rect } | null>(null);
  // The last place set during this drag: the release can come before React draws the last move.
  const last = useRef(rect);
  const end = (e: ReactPointerEvent<HTMLElement>) => {
    if (!start.current) return;
    start.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    persistRect(last.current);
  };
  return {
    onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current = { x: e.clientX, y: e.clientY, rect };
      last.current = rect;
    },
    onPointerMove: (e: ReactPointerEvent<HTMLElement>) => {
      const s = start.current;
      if (!s) return;
      last.current = change(s.rect, e.clientX - s.x, e.clientY - s.y, viewport());
      setRect(last.current);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
  };
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** Opens and closes the native dialog with `open`; Esc and a click on the backdrop close it. */
function useModal(open: boolean, onClose: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal?.();
    else if (!open && d.open) d.close?.();
  }, [open]);
  return {
    ref,
    // Tab and Shift+Tab stay in the window: from the last control to the first and back.
    onKeyDown: (e: React.KeyboardEvent<HTMLDialogElement>) => {
      if (e.key !== "Tab") return;
      const all = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      const first = all[0];
      const last = all[all.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    },
    onCancel: (e: React.SyntheticEvent) => {
      e.preventDefault();
      close.current();
    },
    // A click outside the window's box is a click on the backdrop. Settings has nothing to lose.
    onClick: (e: React.MouseEvent<HTMLDialogElement>) => {
      if (e.target !== e.currentTarget) return;
      const b = e.currentTarget.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close.current();
    },
  };
}

export interface WindowTab {
  id: string;
  label: string;
  icon: Parameters<typeof Icon>[0]["name"];
  body: ReactNode;
}

/** Arrow keys of the tab rail: Down and Right go to the next tab, Up and Left to the one before. The
 *  rail is a column, and a row on a phone width, so both pairs move (el-tabs: "ArrowRight moves"). */
const TAB_STEP: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

/** The tab rail: a vertical tablist, the arrows, Home and End move between tabs. */
function TabRail({ tabs, value, onChange, idOf }: { tabs: WindowTab[]; value: number; onChange: (i: number) => void; idOf: (i: number) => { tab: string; panel: string } }) {
  const rail = useRef<HTMLDivElement>(null);
  const onKey = (e: React.KeyboardEvent) => {
    const step = TAB_STEP[e.key] ?? 0;
    const next = step ? (value + step + tabs.length) % tabs.length : e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    onChange(next);
    rail.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  };
  return (
    <div aria-orientation="vertical" className="settings-window__rail" onKeyDown={onKey} ref={rail} role="tablist">
      {tabs.map((t, i) => (
        <button aria-controls={idOf(i).panel} aria-selected={i === value} className="settings-window__tab" id={idOf(i).tab} key={t.id} onClick={() => onChange(i)} role="tab" tabIndex={i === value ? 0 : -1} type="button">
          <Icon name={t.icon} />
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** `foot`: a short line below the tabs, at the bottom of the rail (the app version). */
export function SettingsWindow({ open, onClose, title, tabs, foot }: { open: boolean; onClose: () => void; title: string; tabs: WindowTab[]; foot?: string }) {
  const modal = useModal(open, onClose);
  const { rect, setRect, narrow } = useWindowRect(open);
  const [tab, setTab] = useState(0);
  const base = useId();
  const idOf = (i: number) => ({ tab: `${base}-tab-${i}`, panel: `${base}-panel-${i}` });
  const drag = useRectDrag(rect, setRect, moved);
  const grip = useRectDrag(rect, setRect, resizedHeight);
  const onGripKey = (e: React.KeyboardEvent) => {
    const d = keyResize(e.key, e.shiftKey);
    if (!d) return;
    e.preventDefault();
    const next = resized(rect, d.dw, d.dh, viewport());
    setRect(next);
    persistRect(next);
  };
  const style = narrow ? undefined : { left: rect.x, top: rect.y, width: rect.w, height: rect.h };
  const current = tabs[tab] ?? tabs[0]!;
  return (
    <dialog aria-labelledby={`${base}-title`} className={`settings-window${narrow ? " settings-window--narrow" : ""}`} onCancel={modal.onCancel} onClick={modal.onClick} onKeyDown={modal.onKeyDown} ref={modal.ref} style={style}>
      <header className="settings-window__bar" {...(narrow ? {} : drag)} title={narrow ? undefined : "Drag to move"}>
        <h2 className="settings-window__title" id={`${base}-title`}>
          {title}
        </h2>
        <button aria-label="Close" className="kit-btn kit-btn--ghost kit-btn--icon kit-btn--sm" onClick={onClose} type="button">
          <Icon name="x" />
        </button>
      </header>
      <div className="settings-window__main">
        <div className="settings-window__side">
          <TabRail idOf={idOf} onChange={setTab} tabs={tabs} value={tab} />
          {foot ? <p className="settings-window__foot">{foot}</p> : null}
        </div>
        {/* Every tab has its panel, so each aria-controls names one (el-tabs); only the shown one holds its body. */}
        {tabs.map((t, i) => (
          <div aria-labelledby={idOf(i).tab} className="settings-window__body" hidden={i !== tab} id={idOf(i).panel} key={t.id} role="tabpanel" tabIndex={0}>
            {open && i === tab ? current.body : null}
          </div>
        ))}
      </div>
      {narrow ? null : (
        <div aria-label="Resize settings height" aria-orientation="horizontal" aria-valuemax={window.innerHeight} aria-valuemin={0} aria-valuenow={rect.h} aria-valuetext={`${rect.h} pixels high`} className="settings-window__grip" onKeyDown={onGripKey} role="separator" tabIndex={0} title="Drag to change the height; Up and Down change it too" {...grip}>
          <span aria-hidden="true" className="settings-window__grip-bar" />
        </div>
      )}
    </dialog>
  );
}
