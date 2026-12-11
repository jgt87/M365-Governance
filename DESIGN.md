---
colors:                 # this project's palette: its own decision, no shared default
  bg: "#fafafa"
  surface: "#ffffff"
  ink: "#18181b"          # text on bg/surface >= 4.5:1
  muted: "#52525b"        # >= 4.5:1 for text, 3:1 for icons
  border: "#e4e4e7"       # dividers
  border-strong: "#71717a" # field and button edges >= 3:1
  accent: "#27272a"       # grey accent (D-004)
  on-accent: "#fafafa"    # text on accent >= 4.5:1
  danger: "#b91c1c"       # status hues; always paired with an icon or word
risk:                     # domain group (D-004): findings only, never on chrome
  high: "#b91c1c"         # red, 6.5:1 on white
  medium: "#b45309"       # amber, 5.0:1 on white
  low: "#52525b"          # neutral grey
  unreadable: "#71717a"   # "not readable": its own state, dashed outline, never "no findings"
typography:
  ui: "'Segoe UI', system-ui, sans-serif"   # system font, no webfont to bundle
  mono: "'Cascadia Mono', ui-monospace, Consolas, monospace"
  scale: [10, 11, 12, 13, 14, 16, 20]
  roles:                # weight / size / line height on a 4px grid; tokens --type-<role>
    label:   { weight: 500, size: 11, line: 16 }
    meta:    { weight: 400, size: 12, line: 16 }
    body:    { weight: 400, size: 13, line: 20 }
    control: { weight: 500, size: 14, line: 20 }
    title:   { weight: 600, size: 16, line: 24 }
    heading: { weight: 600, size: 20, line: 28 }
    code:    { weight: 400, size: 13, line: 20, family: mono }
rounded: { sm: 4, md: 6, lg: 8 }
spacing: [2, 4, 6, 8, 12, 16, 24, 32]   # px at the default root; tokens are rem (0.25rem = 4px)
motion: { tempo: 1 }                    # 0.75-1.5; scales durations, never drags, springs, hover delays or spinners
components:
  button: { height: 32, radius: "{rounded.md}", background: "{colors.accent}" }   # the same on touch; every control >= 24px drawn, no invisible tap area
  input:  { height: 32, radius: "{rounded.sm}", border: "{colors.border}" }
---

# Design — M365 Governance

## Overview
Creative North Star: **"Audit ledger"**. A dense, grey working surface like a well-kept
spreadsheet. Tables carry the page; colour appears only where a finding has a risk level
(D-004). Light and dark modes, both whole, and two palettes: the kit's blue tokens
(`kit/tokens-blue.css`, the default, operator 11 Dec 2026) and its neutral grey tokens, scoped to
`<html data-palette="grey">` in the generated `palette-grey.css` (`npm run palettes`). Settings at
the bottom of the side menu choose Mode (System follows the computer, Light, Dark) and Theme; the
browser keeps both, and `public/theme-init.js` applies them before the first paint. The site report
is always light with the blue palette (`REPORT_COLOURS`, held to the token files by a test).

Tokens live in `src/styles/tokens.css` (copied from CommonShared `templates/tokens.css`).
No hard-coded colours or sizes in components.

## Named Rules
- **The Colour Is Content Rule** — accent marks action, focus, selection; never decoration.
- **Flat-By-Default** — shadows only on floating layers (menus, dialogs, popovers).
- **Paired-Signal** — every status colour comes with text or an icon.
- **Risk-Only Colour** — red and amber mark a finding's risk level and nothing else (D-004).
- **Unreadable-Is-Not-Safe** — a site the account cannot read shows "Not readable", never an empty or green state.

## Motion
120–200 ms ease-out on opacity/transform only; global `prefers-reduced-motion` rule.

## Do's / Don'ts
- Do: 2px `:focus-visible` outline with 2px offset; `tabular-nums` on numbers.
- Don't: gradient text, glassmorphism, glowing shadows, "connected" status pills.
