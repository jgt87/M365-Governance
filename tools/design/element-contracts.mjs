// The measurable lines of the element specs (rules/elements/), one contract each, run in a rendered
// page by check-elements.mjs. A contract names its element, the selector of each instance in the
// kit gallery (a project names its own in design-check.json "elements"), the kit files that carry
// it, and a test that runs in the page: test(els, h) returns a list of problems, one per broken
// instance; h is the helper set in check-elements.mjs (sizes, tokens, names, events). `pick`, on a
// contract about some instances only (the disabled ones), narrows a project's selector to them;
// `skip` leaves out instances that belong to another element (a <button role="switch"> is a switch,
// not a push button, so a project's plain "button" selector does not hand it to the button contracts).
// Which spec line a contract holds is written in sync/rule-checks.json "elements" (elements#<tag>).
// The tests below are serialised into the page, so they use only their arguments and browser APIs.

const G = (id, sel) => sel.split(',').map((s) => `#${id} ${s.trim()}`).join(', ');
// A <button> whose role makes it another element, measured by that element's contracts instead.
const OWN_ROLE = '[role=switch], [role=tab], [role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=option], [role=radio], [role=checkbox]';

export const CONTRACTS = [
  // ---------- button ----------
  { tag: 'button-native', skip: OWN_ROLE, el: 'el-button', sel: G('el-button', '.kit-button'), parts: ['css/02a-button.css'],
    say: 'a native <button> with an explicit type, touch-action: manipulation and a pointer cursor',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const p = [];
      if (e.tagName !== 'BUTTON' && e.tagName !== 'A') p.push('is a <' + e.tagName.toLowerCase() + '>, not a <button>');
      if (e.tagName === 'BUTTON' && !e.hasAttribute('type')) p.push('has no type attribute (type="button" unless it submits)');
      if (s.touchAction !== 'manipulation') p.push('touch-action ' + s.touchAction);
      if (e.getAttribute('aria-disabled') !== 'true' && s.cursor !== 'pointer') p.push('cursor ' + s.cursor);
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'button-look', skip: OWN_ROLE, el: 'el-button', sel: G('el-button', '.kit-button:not(.kit-button--link)'), parts: ['css/02a-button.css'],
    say: 'height from the control tokens, 1px edge, padding 0 12px, radius --radius-element',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const p = [];
      const H = e.getBoundingClientRect().height;
      if (!h.controlHeight(H, e)) p.push('height ' + H + 'px, not a control height token');
      if (!h.near(h.px(s.borderTopWidth), 1)) p.push('edge ' + s.borderTopWidth);
      if (!h.near(h.px(s.paddingLeft), 12) && !h.near(h.px(s.paddingLeft), 8) && !h.near(h.px(s.paddingLeft), 16)) p.push('padding-left ' + s.paddingLeft);
      if (!h.near(h.px(s.borderTopLeftRadius), h.len('--radius-element', e))) p.push('radius ' + s.borderTopLeftRadius + ', --radius-element is ' + h.len('--radius-element', e) + 'px');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'button-heights', skip: OWN_ROLE, el: 'el-button', sel: G('el-button', '.kit-button:not(.kit-button--link)'), parts: ['css/02a-button.css'],
    say: 'every button is 28, 32 or 36px high',
    test: (els, h) => els.filter((e) => ![28, 32, 36].some((v) => h.near(e.getBoundingClientRect().height, v))).map((e) => h.where(e) + ': ' + e.getBoundingClientRect().height + 'px') },
  { tag: 'button-label', skip: OWN_ROLE, el: 'el-button', sel: G('el-button', '.kit-button:not(.kit-button--link)'), parts: ['css/02a-button.css'],
    say: 'label 13-14px (16 brand), weight 500, primary 600',
    test: (els, h) => els.flatMap((e) => {
      const f = h.fs(e); const w = h.fw(e); const p = [];
      if (!h.in(f, 12, h.brand ? 16 : 14)) p.push(f + 'px');
      if (w < 500 || w > 600) p.push('weight ' + w);
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'button-icon', pick: ':has(svg)', skip: OWN_ROLE, el: 'el-button', sel: G('el-button', '.kit-button:has(svg)'), parts: ['css/02a-button.css', 'css/01-icon.css'],
    say: 'an icon in a button is 16px and 8px from the label',
    test: (els, h) => els.flatMap((e) => {
      const svg = [...e.querySelectorAll('svg')].find(h.seen); if (!svg) return []; const r = svg.getBoundingClientRect(); const p = [];
      if (!h.near(h.px(h.cs(svg).width), 16) || !h.near(h.px(h.cs(svg).height), 16)) p.push('icon ' + h.cs(svg).width + '×' + h.cs(svg).height);
      const t = h.textBox(e);
      if (t) { const gap = t.left > r.right ? t.left - r.right : r.left - t.right; if (!h.in(gap, 6, 8)) p.push('gap ' + Math.round(gap) + 'px to the label'); }
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'button-toggle', pick: '[aria-pressed=true]', el: 'el-button', sel: G('el-icon-button', '[aria-pressed=true]') + ', ' + G('el-toolbar', '[aria-pressed=true]'), parts: ['css/02a-button.css', 'css/02b-icon-button.css'],
    say: 'a pressed toggle is aria-pressed="true" on the --accent-soft fill',
    test: (els, h) => els.filter((e) => !h.isCol(h.cs(e).backgroundColor, '--accent-soft', e)).map((e) => h.where(e) + ': fill ' + h.cs(e).backgroundColor + ', --accent-soft is ' + h.col('--accent-soft', e)) },
  { tag: 'button-disabled', pick: '[aria-disabled=true]', el: 'el-button', sel: G('el-button', '[aria-disabled=true]') + ', ' + G('el-toolbar', '[aria-disabled=true]'), parts: ['css/02a-button.css', 'kit/guard.js'],
    say: 'disabled is a focusable aria-disabled control at opacity .4-.5 with a not-allowed cursor, and a press runs no handler',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const p = [];
      if (e.hasAttribute('disabled')) p.push('native disabled (use aria-disabled)');
      if (e.tabIndex < 0 && !e.closest('[role=toolbar], [role=radiogroup], [role=tablist], [role=menu], [role=tree], [role=grid]')) p.push('not focusable');
      if (!h.in(Number(s.opacity), 0.4, 0.5)) p.push('opacity ' + s.opacity);
      if (s.cursor !== 'not-allowed') p.push('cursor ' + s.cursor);
      if (!h.pressBlocked(e)) p.push('a click reaches its handler');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'button-busy', pick: '[aria-busy=true]', el: 'el-button', sel: '.kit-button[aria-busy=true]:not([inert] *), .kit-icon-button[aria-busy=true]:not([inert] *)', parts: ['css/02a-button.css', 'css/08a-loading.css', 'kit/guard.js'],
    say: 'a busy button is aria-busy with a spinner already turning, and a second press runs no handler',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const spin = [...e.querySelectorAll('*')].find((x) => h.cs(x).animationName !== 'none' && h.seen(x));
      if (!spin) p.push('no turning spinner inside');
      if (!h.pressBlocked(e)) p.push('a click reaches its handler');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },

  // ---------- icon button, icon ----------
  { tag: 'icon-button-square', el: 'el-icon-button', sel: G('el-icon-button', '.kit-icon-button'), parts: ['css/02b-icon-button.css'],
    say: 'square: width = height, 28, 32 or 36px',
    test: (els, h) => els.filter((e) => { const r = e.getBoundingClientRect(); return !h.near(r.width, r.height) || ![28, 32, 36].some((v) => h.near(r.height, v)); })
      .map((e) => { const r = e.getBoundingClientRect(); return h.where(e) + ': ' + r.width + '×' + r.height; }) },
  { tag: 'icon-button-name', el: 'el-icon-button', sel: G('el-icon-button', '.kit-icon-button') + ', ' + G('el-toolbar', '.kit-icon-button'), parts: ['css/02b-icon-button.css', 'css/01-icon.css'],
    say: 'named by aria-label (not title); its icon is aria-hidden, 16px (20 in rails)',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const svg = [...e.querySelectorAll('svg')].find(h.seen);
      if (!(e.getAttribute('aria-label') || '').trim() && !e.getAttribute('aria-labelledby')) p.push('no aria-label');
      if (svg && svg.getAttribute('aria-hidden') !== 'true') p.push('icon not aria-hidden');
      if (svg && ![16, 20].some((v) => h.near(h.px(h.cs(svg).width), v))) p.push('icon ' + h.cs(svg).width);
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'icon-button-disabled', pick: '[aria-disabled=true]', el: 'el-icon-button', sel: G('el-toolbar', '.kit-icon-button[aria-disabled=true]') + ', ' + G('el-icon-button', '[aria-disabled=true]'), parts: ['css/02b-icon-button.css', 'kit/guard.js'],
    say: 'a disabled icon button keeps pointer events (its tooltip says why) and ignores the press',
    test: (els, h) => els.flatMap((e) => {
      const p = [];
      if (h.cs(e).pointerEvents === 'none') p.push('pointer-events: none');
      if (e.hasAttribute('disabled')) p.push('native disabled');
      if (!h.pressBlocked(e)) p.push('a click reaches its handler');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'icon-svg', el: 'el-icon', sel: G('el-icon', 'svg.kit-icon'), parts: ['css/01-icon.css'],
    say: 'inline SVG in currentColor, sized by class (no width/height attributes), a fixed square that never shrinks, aria-hidden or role="img" with a label',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const r = e.getBoundingClientRect();
      const named = () => e.getAttribute('role') === 'img' && (e.getAttribute('aria-label') || '').trim();
      return h.probe([
        () => (e.hasAttribute('width') || e.hasAttribute('height')) && 'width/height attributes',
        () => !h.near(r.width, r.height) && r.width + '×' + r.height,
        () => s.flexShrink !== '0' && 'flex-shrink ' + s.flexShrink,
        () => s.stroke !== s.color && s.fill !== s.color && 'neither stroke nor fill is currentColor',
        () => e.getAttribute('aria-hidden') !== 'true' && !named() && 'neither aria-hidden nor role="img" with a label',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },

  // ---------- check box, radio, switch ----------
  { tag: 'check-native', pick: 'input[type=checkbox]', el: 'el-checkbox', sel: G('el-checkbox', 'input[type=checkbox]'), parts: ['css/05a-check-radio.css'],
    say: 'a native check box in accent-color, 14-16px',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const r = e.getBoundingClientRect();
      if (!h.isCol(h.cs(e).accentColor, '--accent', e)) p.push('accent-color ' + h.cs(e).accentColor);
      if (!h.in(r.width, 14, 16)) p.push(r.width + 'px');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'check-label', pick: 'label', el: 'el-checkbox', sel: G('el-checkbox', 'label:has(> input[type=checkbox])') + ', ' + G('el-radio', 'label:not(.kit-check--card):has(> input[type=radio])'), parts: ['css/05a-check-radio.css'],
    say: 'the label right of the box, 8px apart, centred on it, 13-14px',
    test: (els, h) => els.flatMap((e) => {
      const box = e.querySelector('input').getBoundingClientRect(); const t = h.textBox(e); const p = [];
      if (!t) return [];
      const gap = t.left - box.right;
      if (!h.in(gap, 6, 10)) p.push('gap ' + Math.round(gap) + 'px');
      if (Math.abs((t.top + t.height / 2) - (box.top + box.height / 2)) > 2.5 && t.height < 30) p.push('label not centred on the box');
      const f = h.fs(e.querySelector('span') || e); if (!h.in(f, 13, h.brand ? 16 : 14)) p.push('label ' + f + 'px');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'check-group', pick: 'input', el: 'el-checkbox', sel: G('el-checkbox', 'input[type=checkbox]') + ', ' + G('el-radio', 'input[type=radio]'), parts: [],
    say: 'boxes and radios in a group sit in a fieldset with a legend',
    test: (els, h) => els.filter((e) => { const f = e.closest('fieldset'); return !f || !f.querySelector(':scope > legend'); }).map((e) => h.where(e) + ': not in a fieldset with a legend') },
  { tag: 'radio-native', pick: 'input[type=radio]', el: 'el-radio', sel: G('el-radio', 'input[type=radio]'), parts: ['css/05a-check-radio.css'],
    say: 'a native radio in accent-color, 14-16px, one name per group (one tab stop, arrows move)',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const r = e.getBoundingClientRect();
      if (!h.isCol(h.cs(e).accentColor, '--accent', e)) p.push('accent-color ' + h.cs(e).accentColor);
      if (!h.in(r.width, 14, 16)) p.push(r.width + 'px');
      if (!e.name) p.push('no name, so not one group');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'switch-aria', el: 'el-switch', sel: G('el-switch', '.kit-switch'), parts: ['css/05b-switch.css', 'kit/switch.js'],
    say: '<button role="switch" aria-checked>, track 36×20 with a pill radius, named by its setting; a click flips aria-checked, and so does a click on its row (the drawn row is the target, docs/17 §2)',
    test: async (els, h) => {
      // A framework may render the new state after the click returns, so each click gets a moment.
      const flips = async (e) => {
        if (e.getAttribute('aria-disabled') === 'true') return true;
        const was = e.getAttribute('aria-checked'); e.click(); await h.wait(80);
        if (e.getAttribute('aria-checked') === was) return false;
        e.click(); await h.wait(80); return true;
      };
      // The drawn row is the target (docs/17 §2, operator 28 Nov 2026): a click on the text that
      // names the switch (aria-labelledby, in its row) flips it, as a check box's label row does.
      const rowFlips = async (e) => {
        const lab = document.getElementById((e.getAttribute('aria-labelledby') || '').split(/\s+/)[0]);
        if (!lab || e.contains(lab) || e.getAttribute('aria-disabled') === 'true' || e.getAttribute('aria-busy') === 'true') return true;
        const was = e.getAttribute('aria-checked'); lab.click(); await h.wait(80);
        if (e.getAttribute('aria-checked') === was) return false;
        lab.click(); await h.wait(80); return true;
      };
      const out = [];
      for (const e of els) {
        const r = e.getBoundingClientRect();
        const p = h.probe([
          () => (e.tagName !== 'BUTTON' || e.getAttribute('role') !== 'switch') && 'not <button role="switch">',
          () => !['true', 'false'].includes(e.getAttribute('aria-checked')) && 'no aria-checked',
          () => (!h.near(r.width, 36, 1) || !h.near(r.height, 20, 1)) && 'track ' + r.width + '×' + r.height,
          () => h.px(h.cs(e).borderTopLeftRadius) < r.height / 2 - 1 && 'not a pill',
          () => !h.name(e) && 'no name',
        ]);
        if (!(await flips(e))) p.push('a click does not change aria-checked');
        else if (!(await rowFlips(e))) p.push('a click on its row text does not change aria-checked (the row is the target)');
        out.push(...p.map((x) => h.where(e) + ': ' + x));
      }
      return out;
    } },

  // ---------- text field, select, segmented, slider ----------
  { tag: 'field-box', pick: 'input', el: 'el-text-field', sel: G('el-text-field', 'input.kit-input:not([type=checkbox]):not([type=radio])'), parts: ['css/04a-field.css'],
    say: 'the field box: 1px edge, radius --radius-element, padding 0 8px, the button height, 13-14px text',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const p = []; const H = e.getBoundingClientRect().height;
      if (!h.near(h.px(s.borderTopWidth), 1)) p.push('edge ' + s.borderTopWidth);
      if (!h.near(h.px(s.borderTopLeftRadius), h.len('--radius-element', e))) p.push('radius ' + s.borderTopLeftRadius);
      if (!h.in(h.px(s.paddingLeft), 8, 12)) p.push('padding-left ' + s.paddingLeft);
      if (!h.controlHeight(H, e)) p.push('height ' + H + 'px, not a control height token');
      if (!h.in(h.fs(e), 13, h.brand ? 16 : 14)) p.push(h.fs(e) + 'px text');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'field-label', pick: ':has(> label)', el: 'el-text-field', sel: G('el-text-field', '.kit-field:has(> label + input)'), parts: ['css/04a-field.css'],
    say: 'a visible <label for> above the box, 11-12px, 4-6px from it',
    test: (els, h) => els.flatMap((e) => {
      const l = e.querySelector(':scope > label'); const i = e.querySelector(':scope > input'); const p = [];
      if (l.htmlFor !== i.id) p.push('the label is not for its field');
      if (!h.in(h.fs(l), 11, 12)) p.push('label ' + h.fs(l) + 'px');
      const gap = i.getBoundingClientRect().top - l.getBoundingClientRect().bottom;
      if (!h.in(gap, 3.5, 6.5)) p.push(Math.round(gap) + 'px between label and box');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'field-errors', pick: '[aria-invalid=true]', el: 'el-text-field', sel: G('el-text-field', '[aria-invalid=true]'), parts: ['css/04a-field.css'],
    say: 'an invalid field is aria-invalid with its message linked by aria-describedby, 12px with an icon or word',
    test: (els, h) => els.flatMap((e) => {
      const ids = (e.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
      const msg = ids.map((id) => document.getElementById(id)).find((m) => m && h.seen(m));
      if (!msg) return [h.where(e) + ': no visible message linked by aria-describedby'];
      return h.in(h.fs(msg), 12, 12) ? [] : [h.where(e) + ': message ' + h.fs(msg) + 'px'];
    }) },
  { tag: 'select-like-field', pick: 'select', el: 'el-select', sel: G('el-select', 'select'), parts: ['css/04a-field.css', 'css/04b-select.css'],
    say: 'a native select styled like a text field (same height, edge, radius) with appearance: none and an SVG chevron',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const p = [];
      if (s.appearance !== 'none') p.push('appearance ' + s.appearance);
      if (!h.controlHeight(e.getBoundingClientRect().height, e)) p.push('height ' + e.getBoundingClientRect().height);
      if (!h.near(h.px(s.borderTopLeftRadius), h.len('--radius-element', e))) p.push('radius ' + s.borderTopLeftRadius);
      if (!e.parentElement.querySelector('svg')) p.push('no SVG chevron beside it');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'segmented-aria', el: 'el-segmented', sel: G('el-segmented', '[role=radiogroup]'), parts: ['css/03-segmented.css', 'kit/segmented.js', 'kit/roving.js'],
    say: 'role="radiogroup" with a name, segments role="radio" + aria-checked, one tab stop, ArrowRight moves and selects',
    test: (els, h) => els.flatMap((g) => {
      const p = []; const items = [...g.querySelectorAll('[role=radio]')];
      if (!h.name(g)) p.push('no name');
      if (!items.length || items.some((i) => !['true', 'false'].includes(i.getAttribute('aria-checked')))) p.push('segments are not role="radio" with aria-checked');
      if (items.filter((i) => i.tabIndex >= 0).length !== 1) p.push(items.filter((i) => i.tabIndex >= 0).length + ' tab stops');
      const on = items.find((i) => i.getAttribute('aria-checked') === 'true');
      if (on) { on.focus(); h.key(on, 'ArrowRight'); const now = items.find((i) => i.getAttribute('aria-checked') === 'true');
        if (now === on || document.activeElement !== now) p.push('ArrowRight does not move and select'); else { h.key(now, 'ArrowLeft'); } }
      return p.map((x) => h.where(g) + ': ' + x);
    }) },
  { tag: 'segmented-look', el: 'el-segmented', sel: G('el-segmented', '.kit-segmented'), parts: ['css/03-segmented.css'],
    say: 'track 1px edge, 2px inner padding (1px where 2px would leave segments under 24px: the small track), height --control-h; labels 13-14px on one line',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const p = [];
      if (!h.near(h.px(s.borderTopWidth), 1)) p.push('edge ' + s.borderTopWidth);
      // Segments are drawn at least 24px (docs/17 §2, operator 28 Nov 2026): a 28px track takes 1px.
      const floor = () => {
        const pad = e.getBoundingClientRect().height - 2 * h.px(s.borderTopWidth) - 4 >= 23.5 ? 2 : 1;
        const out = h.near(h.px(s.paddingLeft), pad) || h.near(h.px(s.paddingTop), pad) ? [] : ['padding ' + s.padding + ', want ' + pad + 'px'];
        for (const i of e.querySelectorAll('[role=radio]')) if (h.seen(i) && i.getBoundingClientRect().height < 23.5) out.push('segment ' + Math.round(i.getBoundingClientRect().height) + 'px, under 24');
        return out;
      };
      p.push(...floor());
      if (!h.controlHeight(e.getBoundingClientRect().height, e)) p.push('height ' + e.getBoundingClientRect().height);
      for (const i of e.querySelectorAll('[role=radio]')) if (i.textContent.trim() && !h.in(h.fs(i), 13, 14)) p.push(h.fs(i) + 'px label');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'slider-native', el: 'el-slider', sel: G('el-slider', '.kit-slider'), parts: ['css/05c-slider.css'],
    say: 'a native range in accent-color, its value beside it right-aligned in tabular-nums with its unit',
    test: (els, h) => els.flatMap((e) => {
      const r = e.querySelector('input[type=range]'); const out = e.querySelector('output'); const p = [];
      if (!r) return [h.where(e) + ': no native range'];
      if (!h.isCol(h.cs(r).accentColor, '--accent', r)) p.push('accent-color ' + h.cs(r).accentColor);
      if (!out) p.push('no value beside it');
      else { if (!/tabular-nums/.test(h.cs(out).fontVariantNumeric)) p.push('value not tabular-nums'); if (!/right|end/.test(h.cs(out).textAlign)) p.push('value not right-aligned'); }
      return p.map((x) => h.where(e) + ': ' + x);
    }) },

  // ---------- badges and chips ----------
  { tag: 'badge-size', el: 'el-badge', sel: G('el-badge', '.kit-badge'), parts: ['css/09a-badge.css'],
    say: 'height 18-20px (24 for chips), text 11px (10 for a marked glyph), weight 500-600',
    test: (els, h) => els.flatMap((e) => {
      const H = e.getBoundingClientRect().height; const p = [];
      if (!h.in(H, 18, 20) && !h.near(H, 24)) p.push('height ' + H);
      if (!h.in(h.fs(e), 10, h.brand ? 13 : 11)) p.push(h.fs(e) + 'px');
      if (!h.in(h.fw(e), 500, 600)) p.push('weight ' + h.fw(e));
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'badge-count', el: 'el-badge', sel: G('el-badge', '.kit-badge--count'), parts: ['css/09a-badge.css'],
    say: 'counts in tabular-nums, capped at "99+"',
    // Only badges that show a count: a "Beta" or "Draft" badge has no digit to set in tabular-nums
    // (a test audit, 24 Nov 2026). None with a count: not tried.
    test: (els, h) => (els.some((e) => /\d/.test(e.textContent)) ? els.filter((e) => /\d/.test(e.textContent)).flatMap((e) => {
      const p = []; const n = e.textContent.trim();
      if (!/tabular-nums/.test(h.cs(e).fontVariantNumeric)) p.push('not tabular-nums');
      if (/^\d+$/.test(n) && Number(n) > 99) p.push('shows ' + n + ' (cap at 99+)');
      return p.map((x) => h.where(e) + ': ' + x);
    }) : null) },
  { tag: 'chip-filter', pick: '[aria-pressed]', el: 'el-badge', sel: G('el-badge', 'button[aria-pressed]'), parts: ['css/09b-chip.css'],
    say: 'filter chips are buttons with aria-pressed; a selected one is on --accent-soft',
    test: (els, h) => els.filter((e) => e.getAttribute('aria-pressed') === 'true' && !h.isCol(h.cs(e).backgroundColor, '--accent-soft', e))
      .map((e) => h.where(e) + ': selected fill ' + h.cs(e).backgroundColor) },
  { tag: 'chip-remove', el: 'el-badge', sel: G('el-badge', '.kit-chip button') + ', ' + G('el-tag-input', '.kit-chip button'), parts: ['css/09b-chip.css', 'kit/tags.js'],
    say: 'remove controls are real buttons named "Remove <name>"',
    // The remove control of each chip, never its name button, and only chips that have one: a plain
    // badge ("Beta", a count) is no removable chip (a test audit, 24 Nov 2026). A remove control is
    // icon-only or says remove/delete/clear/close; one that is not a <button> fails. None: not tried.
    test: (els, h) => {
      const CTRL = 'button, [role=button], [class*=remove]:not(svg), [class*=close]:not(svg), [class*=delete]:not(svg)';
      const removes = (b) => /remove|delete|dismiss|clear|close|×|✕|✖/i.test((b.getAttribute('class') || '') + ' ' + h.name(b)) || !b.textContent.trim();
      const found = [...new Set(els.flatMap((e) => (e.matches(CTRL) ? [e] : [...e.querySelectorAll(CTRL)])))]
        .filter((b) => removes(b) && !(b.tagName !== 'BUTTON' && b.querySelector('button')));
      if (!found.length) return null;
      return found.filter((e) => e.tagName !== 'BUTTON' || !/^Remove\s+\S/.test(h.name(e))).map((e) => h.where(e) + ': named "' + h.name(e) + '"');
    } },

  // ---------- navigation ----------
  { tag: 'crumbs-aria', el: 'el-breadcrumbs', sel: G('el-breadcrumbs', 'nav'), parts: ['kit/breadcrumbs.js'],
    say: 'a nav with its own aria-label around an ol; the current page is plain text with aria-current="page"; no typed separators',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const cur = e.querySelector('[aria-current=page]');
      if (!(e.getAttribute('aria-label') || '').trim()) p.push('nav without aria-label');
      if (!e.querySelector('ol')) p.push('no ol');
      if (!cur) p.push('no aria-current="page"'); else if (cur.closest('a[href]')) p.push('the current page is a link');
      if ([...e.querySelectorAll('li')].some((li) => /^\s*[/>›»]\s*$/.test([...li.childNodes].filter((n) => n.nodeType === 3).map((n) => n.nodeValue).join('')))) p.push('typed separators');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'crumbs-look', el: 'el-breadcrumbs', sel: G('el-breadcrumbs', 'nav'), parts: ['css/10c-breadcrumbs.css'],
    say: 'one row of 13-14px text; ancestors --muted, the current page --ink at 600',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const cur = e.querySelector('[aria-current=page]'); const a = e.querySelector('a');
      const lis = [...e.querySelectorAll('li')].filter(h.seen);
      const tops = lis.map((l) => l.getBoundingClientRect().top);
      if (lis.length && Math.max(...tops) - Math.min(...tops) > 6) p.push('wraps onto a second row');
      if (a && !h.in(h.fs(a), 13, 14)) p.push(h.fs(a) + 'px');
      if (a && !h.isCol(h.cs(a).color, '--muted', a)) p.push('ancestor colour ' + h.cs(a).color);
      if (cur && (!h.isCol(h.cs(cur).color, '--ink', cur) || h.fw(cur) < 600)) p.push('current page ' + h.cs(cur).color + ' at ' + h.fw(cur));
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'pager-aria', el: 'el-pagination', sel: G('el-pagination', 'nav.kit-pagination'), parts: ['kit/pagination.js'],
    say: 'a nav with its own aria-label; the current page aria-current="page"; page buttons named "Page N"; Previous and Next in words; ellipses aria-hidden',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const btns = [...e.querySelectorAll('button')];
      if (!(e.getAttribute('aria-label') || '').trim()) p.push('no aria-label');
      const nums = btns.filter((b) => /^[\d.,\s]+$/.test(b.textContent.trim()));
      if (nums.length && !e.querySelector('[aria-current=page]')) p.push('no aria-current="page"');
      if (nums.some((b) => !/^Page [\d.,\s]+$/.test(h.name(b)))) p.push('page buttons not named "Page N"');
      if (!btns.some((b) => /^Previous/.test(h.name(b))) || !btns.some((b) => /^Next/.test(h.name(b)))) p.push('no Previous / Next named in words');
      if ([...e.querySelectorAll('*')].some((x) => x.children.length === 0 && /^(…|\.\.\.)$/.test(x.textContent.trim()) && !x.closest('[aria-hidden=true]'))) p.push('an ellipsis is read out');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'pager-boxes', el: 'el-pagination', sel: G('el-pagination', 'nav.kit-pagination'), parts: ['css/10e-pagination.css', 'kit/pagination.js'],
    say: 'one height for every control; page buttons at least --control-h-sm wide; the current page on --accent-soft (or --accent)',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const btns = [...e.querySelectorAll('button')].filter(h.seen);
      const hs = new Set(btns.map((b) => Math.round(b.getBoundingClientRect().height)));
      if (hs.size > 1) p.push('heights ' + [...hs].join('/'));
      const min = h.len('--control-h-sm', e) || 28;
      const narrow = btns.filter((b) => /^\d+$/.test(b.textContent.trim()) && b.getBoundingClientRect().width < min - 0.5);
      if (narrow.length) p.push(narrow.length + ' page button(s) under ' + min + 'px wide');
      const cur = e.querySelector('[aria-current=page]');
      if (cur && !h.anyCol(h.cs(cur).backgroundColor, ['--accent-soft', '--accent'], cur)) p.push('current page fill ' + h.cs(cur).backgroundColor);
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'pager-ends', el: 'el-pagination', sel: G('el-pagination', 'nav.kit-pagination'), parts: ['kit/pagination.js'],
    say: 'Previous on page 1 (and Next on the last page) stays focusable with aria-disabled, never native disabled',
    test: (els, h) => els.flatMap((e) => {
      const btns = [...e.querySelectorAll('button')]; const p = [];
      if (btns.some((b) => b.disabled)) p.push('a native disabled button');
      const cur = e.querySelector('[aria-current=page]');
      const prev = btns.find((b) => /^Previous/.test(h.name(b)));
      if (cur && cur.textContent.trim() === '1' && prev && prev.getAttribute('aria-disabled') !== 'true') p.push('Previous on page 1 is not aria-disabled');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'tabs-aria', el: 'el-tabs', sel: G('el-tabs', '[role=tablist]'), parts: ['kit/tabs.js', 'kit/roving.js'],
    say: 'role tablist/tab/tabpanel with aria-selected and aria-controls, hidden panels use hidden, one tab stop, ArrowRight moves',
    test: (els, h) => els.flatMap((l) => {
      const tabs = [...l.querySelectorAll('[role=tab]')];
      if (!tabs.length) return [h.where(l) + ': no role="tab"'];
      const panelOf = (t) => document.getElementById(t.getAttribute('aria-controls') || '');
      const panel = (t) => {
        const p = panelOf(t);
        if (!p || p.getAttribute('role') !== 'tabpanel') return h.name(t) + ': aria-controls names no tabpanel';
        return t.getAttribute('aria-selected') !== 'true' && !p.hidden && h.name(t) + ': its panel is shown while not selected (use hidden)';
      };
      const moves = () => {
        const sel = tabs.find((t) => t.getAttribute('aria-selected') === 'true');
        if (!sel) return false;
        sel.focus(); h.key(sel, 'ArrowRight');
        const bad = document.activeElement === sel || !tabs.includes(document.activeElement);
        h.key(document.activeElement, 'ArrowLeft');
        return bad && 'ArrowRight does not move';
      };
      const stops = tabs.filter((t) => t.tabIndex >= 0).length;
      return h.probe([...tabs.map((t) => () => panel(t)), () => stops !== 1 && stops + ' tab stops', moves]).map((x) => h.where(l) + ': ' + x);
    }) },
  { tag: 'tabs-look', el: 'el-tabs', sel: G('el-tabs', '[role=tab]'), parts: ['css/10-tabs.css'],
    say: 'tab height --control-h, labels 13-14px on one line; selected --ink, others --muted',
    test: (els, h) => els.flatMap((t) => {
      const p = []; const H = t.getBoundingClientRect().height;
      if (!h.near(H, h.len('--control-h', t)) && !h.near(H, 28)) p.push('height ' + H);
      if (!h.in(h.fs(t), 13, h.brand ? 15 : 14)) p.push(h.fs(t) + 'px');
      if (h.cs(t).whiteSpace !== 'nowrap') p.push('may wrap');
      const want = t.getAttribute('aria-selected') === 'true' ? '--ink' : '--muted';
      if (!h.isCol(h.cs(t).color, want, t)) p.push('colour ' + h.cs(t).color + ', want ' + want);
      return p.map((x) => h.where(t) + ': ' + x);
    }) },
  { tag: 'disclosure-aria', el: 'el-disclosure', sel: G('el-disclosure', 'button[aria-expanded][aria-controls]'), parts: ['kit/disclosure.js'],
    say: 'the header is a button with aria-expanded and aria-controls; a closed panel is hidden or inert; a click toggles and focus stays on the header',
    test: async (els, h) => {
      const out = (x) => x.hidden || x.inert || !!x.closest('[hidden], [inert]');
      const res = [];
      for (const b of els) {
        const panel = document.getElementById(b.getAttribute('aria-controls'));
        if (!panel) { res.push(h.where(b) + ': aria-controls names nothing'); continue; }
        const p = [];
        if (b.getAttribute('aria-expanded') === 'false' && !out(panel)) p.push('closed panel is not hidden or inert');
        // A framework may render the new state after the click returns, so give it a moment.
        const was = b.getAttribute('aria-expanded'); b.focus(); b.click(); await h.wait(80);
        if (b.getAttribute('aria-expanded') === was) p.push('a click does not toggle aria-expanded');
        if (document.activeElement !== b) p.push('focus left the header');
        if (b.getAttribute('aria-expanded') !== was) { b.click(); await h.wait(80); }
        res.push(...p.map((x) => h.where(b) + ': ' + x));
      }
      return res;
    } },
  { tag: 'disclosure-look', el: 'el-disclosure', sel: G('el-disclosure', 'button[aria-expanded][aria-controls]'), parts: ['css/10d-disclosure.css'],
    say: 'a full-row header button, --control-h high (--control-h-lg in an accordion), 14px at 500',
    test: (els, h) => els.flatMap((b) => {
      const p = []; const H = b.getBoundingClientRect().height;
      if (!h.near(H, h.len('--control-h', b)) && !h.near(H, h.len('--control-h-lg', b))) p.push('height ' + H);
      if (!h.near(h.fs(b), 14) || h.fw(b) !== 500) p.push(h.fs(b) + 'px at ' + h.fw(b));
      if (b.getBoundingClientRect().width < b.parentElement.getBoundingClientRect().width - 1) p.push('not the full row');
      return p.map((x) => h.where(b) + ': ' + x);
    }) },
  { tag: 'stepper-aria', el: 'el-stepper', sel: G('el-stepper', '.kit-stepper'), parts: ['kit/stepper.js'],
    say: 'a labelled nav around an ol; the current step aria-current="step"',
    test: (els, h) => els.flatMap((e) => {
      const nav = e.querySelector('nav'); const p = [];
      if (!nav || !(nav.getAttribute('aria-label') || '').trim()) p.push('no labelled nav');
      if (!e.querySelector('nav ol')) p.push('no ol');
      if (!e.querySelector('[aria-current=step]')) p.push('no aria-current="step"');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },

  // ---------- overlays ----------
  { tag: 'dialog-native', el: 'el-dialog', sel: G('el-dialog', '[aria-controls][data-kit~=dialog]'), parts: ['kit/dialog.js', 'css/07e-dialog.css'], trigger: true,
    say: 'its trigger opens a modal dialog (a native <dialog> with showModal(), or the app\'s overlay part with role="dialog" and aria-modal="true"), labelled by its title, with a close button named "Close"',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      const p = [];
      const native = () => d.tagName === 'DIALOG' && d.matches(':modal');
      const overlay = () => /^(alert)?dialog$/.test(d.getAttribute('role') || '') && d.getAttribute('aria-modal') === 'true';
      if (!native() && !overlay()) p.push('not a modal dialog (a native <dialog> opened with showModal(), or an overlay with role="dialog" and aria-modal="true")');
      if (!d.getAttribute('aria-labelledby') || !document.getElementById(d.getAttribute('aria-labelledby'))) p.push('not labelled by its title');
      if (![...d.querySelectorAll('button')].some((b) => /^Close\b/.test(h.name(b)))) p.push('no button named "Close"');
      await h.close(d);
      return p;
    })) },
  { tag: 'dialog-look', el: 'el-dialog', sel: G('el-dialog', '[aria-controls][data-kit~=dialog]'), parts: ['css/07e-dialog.css', 'kit/dialog.js'], trigger: true,
    say: '1px edge, radius --radius-page, width min(680px, 100vw - 32px), top ~12vh, max-height 72vh; title 18-20px at 600 in a header with the close button',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      await h.wait(260);
      const s = h.cs(d); const r = d.getBoundingClientRect();
      const title = document.getElementById(d.getAttribute('aria-labelledby') || '');
      const p = h.probe([
        () => !h.near(h.px(s.borderTopWidth), 1) && 'edge ' + s.borderTopWidth,
        () => !h.near(h.px(s.borderTopLeftRadius), h.len('--radius-page', d)) && 'radius ' + s.borderTopLeftRadius,
        () => !h.near(r.width, Math.min(680, innerWidth - 32), 1.5) && 'width ' + Math.round(r.width),
        () => !h.in(r.top, innerHeight * 0.08, innerHeight * 0.16) && 'top at ' + Math.round(r.top / innerHeight * 100) + 'vh',
        () => !h.near(h.px(s.maxHeight), innerHeight * 0.72, 2) && 'max-height ' + s.maxHeight,
        () => title && (!h.in(h.fs(title), 18, 20) || h.fw(title) < 600) && 'title ' + h.fs(title) + 'px at ' + h.fw(title),
      ]);
      await h.close(d);
      return p;
    })) },
  { tag: 'menu-aria', el: 'el-menu', sel: G('el-menu', '[aria-haspopup=menu]'), parts: ['kit/menu.js'], trigger: true,
    say: 'the trigger has aria-haspopup="menu" and aria-expanded (true while open); the panel is role="menu" with menuitem rows',
    test: async (els, h) => (await h.each(els, async (t) => {
      const m = await h.openFor(t); if (!m) return ['nothing opened'];
      const p = [];
      if (t.getAttribute('aria-expanded') !== 'true') p.push('aria-expanded is not "true" while open');
      if (m.getAttribute('role') !== 'menu') p.push('panel role ' + m.getAttribute('role'));
      if (!m.querySelector('[role^=menuitem]')) p.push('no menuitem rows');
      await h.close(m, t);
      return p;
    })) },
  { tag: 'menu-look', el: 'el-menu', sel: G('el-menu', '[aria-haspopup=menu]'), parts: ['css/07c-menu.css', 'kit/menu.js'], trigger: true,
    say: '1px edge, radius --radius-container, min width ~240px, rows 32-36px of 13-14px text',
    test: async (els, h) => (await h.each(els, async (t) => {
      const m = await h.openFor(t); if (!m) return ['nothing opened'];
      const s = h.cs(m); const p = [];
      if (!h.near(h.px(s.borderTopWidth), 1)) p.push('edge ' + s.borderTopWidth);
      if (!h.near(h.px(s.borderTopLeftRadius), h.len('--radius-container', m))) p.push('radius ' + s.borderTopLeftRadius);
      if (m.getBoundingClientRect().width < 200) p.push('width ' + Math.round(m.getBoundingClientRect().width));
      for (const r of [...m.querySelectorAll('[role^=menuitem]')].filter(h.seen)) {
        const H = r.getBoundingClientRect().height;
        if (!h.in(H, 32, 36) || !h.in(h.fs(r), 13, 14)) { p.push('row ' + H + 'px of ' + h.fs(r) + 'px text'); break; }
      }
      await h.close(m, t);
      return p;
    })) },
  { tag: 'popover-aria', el: 'el-popover', sel: G('el-popover', '[data-kit~=popover][aria-controls]'), parts: ['kit/popover.js', 'css/07b-popover.css'], trigger: true,
    say: 'the trigger is a button with aria-expanded and aria-controls; the panel is a non-modal role="dialog" with a label, 1px edge, radius --radius-container, 12px padding',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      const s = h.cs(d); const p = [];
      if (t.tagName !== 'BUTTON' || t.getAttribute('aria-expanded') !== 'true') p.push('trigger is not a button with aria-expanded="true" while open');
      if (d.getAttribute('role') !== 'dialog' || d.getAttribute('aria-modal') === 'true') p.push('panel is not a non-modal role="dialog"');
      if (!h.name(d)) p.push('panel has no label');
      if (!h.near(h.px(s.borderTopWidth), 1)) p.push('edge ' + s.borderTopWidth);
      if (!h.near(h.px(s.borderTopLeftRadius), h.len('--radius-container', d))) p.push('radius ' + s.borderTopLeftRadius);
      await h.close(d, t);
      return p;
    })) },
  { tag: 'palette-aria', el: 'el-command-palette', sel: G('el-command-palette', '#pal-open'), parts: ['kit/palette.js', 'css/07g-palette.css'], trigger: true,
    say: 'a modal dialog with a label; the input role="combobox" with aria-expanded, aria-controls and aria-activedescendant; the list role="listbox" of option rows',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      await h.wait(120);
      const i = d.querySelector('input');
      const combo = () => {
        if (!i || i.getAttribute('role') !== 'combobox' || !i.hasAttribute('aria-expanded') || !i.getAttribute('aria-controls')) return 'input is not a combobox with aria-expanded and aria-controls';
        h.key(i, 'ArrowDown');
        return !i.getAttribute('aria-activedescendant') && 'no aria-activedescendant after ArrowDown';
      };
      const listbox = () => { const l = i && document.getElementById(i.getAttribute('aria-controls') || ''); return (!l || l.getAttribute('role') !== 'listbox' || !l.querySelector('[role=option]')) && 'no listbox of options'; };
      const p = h.probe([
        () => !d.matches(':modal') && d.getAttribute('aria-modal') !== 'true' && 'not modal',
        () => !h.name(d) && 'no label',
        combo, listbox,
      ]);
      await h.close(d);
      return p;
    })) },

  // ---------- data ----------
  { tag: 'table-heads', el: 'el-table', sel: G('el-table', 'table'), parts: ['css/12-table.css'],
    say: 'headers 11-12px at 600, sticky, never wrap; numbers right-aligned in tabular-nums; cells 13-14px; no vertical rules',
    test: (els, h) => els.flatMap((t) => {
      const th = t.querySelector('thead th'); const td = t.querySelector('tbody td');
      const ruled = (c) => h.px(h.cs(c).borderLeftWidth) > 0 || h.px(h.cs(c).borderRightWidth) > 0;
      const numeric = (c) => /^[\d\s.,%€$£-]+$/.test(c.textContent.trim()) && /\d/.test(c.textContent);
      const num = [...t.querySelectorAll('tbody td')].find(numeric);
      return h.probe([
        () => th && (!h.in(h.fs(th), 11, 12) || h.fw(th) < 600) && 'header ' + h.fs(th) + 'px at ' + h.fw(th),
        () => th && ![th, th.parentElement, t.tHead].some((x) => h.cs(x).position === 'sticky') && 'header not sticky',
        () => th && h.cs(th).whiteSpace !== 'nowrap' && 'header may wrap',
        () => td && !h.in(h.fs(td), 13, 14) && 'cells ' + h.fs(td) + 'px',
        () => [...t.querySelectorAll('td, th')].some(ruled) && 'vertical rules',
        () => num && (!/right|end/.test(h.cs(num).textAlign) || !/tabular-nums/.test(h.cs(num).fontVariantNumeric)) && 'a number cell is not right-aligned in tabular-nums',
      ]).map((x) => h.where(t) + ': ' + x);
    }) },
  { tag: 'table-aria', el: 'el-table', sel: G('el-table', 'table'), parts: ['kit/table.js'],
    say: 'a native table with a caption, th scope and aria-sort on the sorted column',
    test: (els, h) => els.flatMap((t) => {
      const p = [];
      if (!t.caption && !t.getAttribute('aria-label') && !t.getAttribute('aria-labelledby')) p.push('no caption or label');
      if ([...t.querySelectorAll('thead th')].some((th) => !th.getAttribute('scope'))) p.push('a th without scope');
      // Only the sorted column carries aria-sort (a table nobody sorted yet has none: a test audit
      // asked for it anyway, 24 Nov 2026); a header that sorts does so with a button.
      const heads = [...t.querySelectorAll('thead th')];
      const sortedLook = (th) => /\b(asc|desc|ascending|descending|sorted|is-sorted)\b/i.test([th, ...th.querySelectorAll('*')].map((x) => x.getAttribute('class') || '').join(' ')) || /[▲▼↑↓]/.test(th.textContent);
      if (heads.some((th) => /^(ascending|descending|other)$/.test(th.getAttribute('aria-sort') || '') && !th.querySelector('button'))) p.push('a sorted header without a sort button');
      if (heads.some((th) => !th.hasAttribute('aria-sort') && th.querySelector('button') && sortedLook(th))) p.push('the sorted column has no aria-sort');
      if (heads.some((th) => !th.querySelector('button') && th.hasAttribute('onclick'))) p.push('a header sorts on a click without a button');
      return p.map((x) => h.where(t) + ': ' + x);
    }) },
  { tag: 'tree-aria', el: 'el-tree', sel: G('el-tree', '[role=tree]'), parts: ['kit/tree.js', 'kit/roving.js'],
    say: 'role tree/treeitem/group, aria-expanded on parents only, one row in the tab order, ArrowDown moves',
    test: (els, h) => els.flatMap((t) => {
      const p = []; const items = [...t.querySelectorAll('[role=treeitem]')];
      if (!items.length) return [h.where(t) + ': no treeitem'];
      // A parent with loaded children needs aria-expanded; one still to load may have no group yet.
      const bare = items.find((i) => i.querySelector('[role=group]') && !i.hasAttribute('aria-expanded'));
      if (bare) p.push(h.name(bare).slice(0, 20) + ': a parent without aria-expanded');
      const stops = [...t.querySelectorAll('[tabindex]')].filter((x) => x.tabIndex >= 0);
      if (stops.length !== 1) p.push(stops.length + ' tab stops');
      if (stops[0]) { stops[0].focus(); h.key(stops[0], 'ArrowDown'); if (document.activeElement === stops[0]) p.push('ArrowDown does not move'); }
      return p.map((x) => h.where(t) + ': ' + x);
    }) },
  { tag: 'tree-rows', el: 'el-tree', sel: G('el-tree', '.kit-tree__row'), parts: ['css/11-tree.css'],
    say: 'rows 28-32px, labels 13-14px, 12-16px indent per level',
    test: (els, h) => {
      const p = els.filter(h.seen).flatMap((r) => { const H = r.getBoundingClientRect().height; return !h.in(H, 28, 32) ? [h.where(r) + ': ' + H + 'px'] : []; });
      const lab = els.map((r) => r.querySelector('.kit-tree__label') || r).find(h.seen);
      if (lab && !h.in(h.fs(lab), 13, 14)) p.push(h.where(lab) + ': ' + h.fs(lab) + 'px');
      const nested = els.find((r) => h.seen(r) && r.closest('[role=group]'));
      if (nested) { const outer = nested.closest('[role=group]').closest('[role=treeitem]').querySelector('.kit-tree__label');
        const inner = nested.querySelector('.kit-tree__label'); const d = inner.getBoundingClientRect().left - outer.getBoundingClientRect().left;
        if (!h.in(d, 12, 16)) p.push('indent ' + Math.round(d) + 'px per level'); }
      return p;
    } },
  { tag: 'progress-aria', el: 'el-progress', sel: G('el-progress', '[role=progressbar], progress'), parts: ['kit/progress.js'],
    say: 'role="progressbar" (or <progress>) with aria-valuemin, aria-valuemax, aria-valuenow, aria-valuetext and a label; an indeterminate one omits aria-valuenow',
    test: (els, h) => els.flatMap((e) => {
      const p = [];
      if (e.tagName !== 'PROGRESS' && e.hasAttribute('aria-valuenow')) for (const a of ['aria-valuemin', 'aria-valuemax']) if (!e.hasAttribute(a)) p.push('no ' + a);
      if (e.hasAttribute('aria-valuenow') && !e.getAttribute('aria-valuetext')) p.push('no aria-valuetext');
      if (!h.name(e)) p.push('no label');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'progress-look', el: 'el-progress', sel: G('el-progress', '.kit-progress__track'), parts: ['css/08b-progress.css', 'kit/progress.js'],
    say: 'track 4-6px with a full radius; the fill is scaled with transform: scaleX, never width',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const H = e.getBoundingClientRect().height; const fill = e.firstElementChild;
      if (!h.in(H, 4, h.brand ? 8 : 6)) p.push('track ' + H + 'px');
      if (h.px(h.cs(e).borderTopLeftRadius) < H / 2 - 0.5) p.push('radius ' + h.cs(e).borderTopLeftRadius);
      if (fill && e.hasAttribute('aria-valuenow') && !/matrix/.test(h.cs(fill).transform)) p.push('fill not scaled by transform');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'meta-list', el: 'el-metadata-list', sel: G('el-metadata-list', 'dl'), parts: ['css/16d-metadata.css'],
    say: 'a dl of div > dt + dd pairs; labels 11-12px --muted at 500 without a trailing colon; values 13-14px',
    test: (els, h) => els.flatMap((dl) => {
      const p = [];
      if ([...dl.children].some((c) => c.tagName !== 'DIV' || !c.querySelector(':scope > dt') || !c.querySelector(':scope > dd'))) p.push('a pair outside its div > dt + dd');
      const dt = dl.querySelector('dt'); const dd = dl.querySelector('dd');
      if (dt && (!h.in(h.fs(dt), 11, 12) || h.fw(dt) !== 500 || !h.isCol(h.cs(dt).color, '--muted', dt))) p.push('label ' + h.fs(dt) + 'px at ' + h.fw(dt) + ' in ' + h.cs(dt).color);
      if ([...dl.querySelectorAll('dt')].some((x) => /:\s*$/.test(x.textContent))) p.push('a label ends in a colon');
      if (dd && !h.in(h.fs(dd), 13, 14)) p.push('value ' + h.fs(dd) + 'px');
      return p.map((x) => h.where(dl) + ': ' + x);
    }) },
  { tag: 'time-element', el: 'el-timestamp', sel: G('el-timestamp', 'time'), parts: ['kit/timestamp.js'],
    say: 'a <time> with a datetime value, never a live region',
    test: (els, h) => els.flatMap((e) => {
      const p = [];
      if (!e.getAttribute('datetime')) p.push('no datetime');
      if (e.closest('[aria-live], [role=status], [role=alert], [role=timer]')) p.push('inside a live region');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },

  // ---------- structure ----------
  { tag: 'card-look', el: 'el-card', sel: G('el-card', '.kit-card'), parts: ['css/16b-card.css'],
    say: 'border or shadow, never both; radius --radius-container; equal padding of 16px (12 compact)',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const p = [];
      if (h.px(s.borderTopWidth) > 0 && s.boxShadow !== 'none') p.push('border and shadow');
      if (!h.near(h.px(s.borderTopLeftRadius), h.len('--radius-container', e))) p.push('radius ' + s.borderTopLeftRadius);
      const pads = [s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft].map(h.px);
      if (new Set(pads).size > 1 || ![12, 16].includes(pads[0])) p.push('padding ' + s.padding);
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'avatar-look', el: 'el-avatar', sel: G('el-avatar', '.kit-avatar'), parts: ['css/17-avatar.css'],
    say: 'a fixed size of 16, 20, 24, 32, 40 or 48-64px that never shrinks; a circle (a rounded square for organisations); images object-fit: cover',
    test: (els, h) => els.flatMap((e) => {
      const r = e.getBoundingClientRect(); const s = h.cs(e); const p = [];
      if (!h.near(r.width, r.height) || !([16, 20, 24, 32, 40].some((v) => h.near(r.width, v)) || h.in(r.width, 48, 64))) p.push(r.width + '×' + r.height);
      if (s.flexShrink !== '0') p.push('flex-shrink ' + s.flexShrink);
      const round = h.px(s.borderTopLeftRadius) >= r.width / 2 - 0.5 || /%/.test(s.borderTopLeftRadius);
      if (!round && !/org/.test(e.className)) p.push('not a circle');
      const img = e.querySelector('img'); if (img && h.cs(img).objectFit !== 'cover') p.push('image object-fit ' + h.cs(img).objectFit);
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'carousel-scroll', el: 'el-carousel', sel: G('el-carousel', '[data-kit~=carousel]'), parts: ['css/16c-carousel.css', 'kit/carousel.js'],
    say: 'native scroll with scroll-snap-type x mandatory and overscroll-behavior-x contain; items snap at their start and fill at most 85% of the track',
    test: (els, h) => els.flatMap((e) => {
      const track = [...e.querySelectorAll('*')].find((x) => /x/.test(h.cs(x).scrollSnapType)) || null; const p = [];
      if (!track) return [h.where(e) + ': no scroll-snap track'];
      if (!/mandatory/.test(h.cs(track).scrollSnapType)) p.push('snap ' + h.cs(track).scrollSnapType);
      if (h.cs(track).overscrollBehaviorX !== 'contain') p.push('overscroll-behavior-x ' + h.cs(track).overscrollBehaviorX);
      const item = track.querySelector('li') || track.firstElementChild;
      if (item && !/start/.test(h.cs(item).scrollSnapAlign)) p.push('items snap ' + h.cs(item).scrollSnapAlign);
      if (item && item.getBoundingClientRect().width > track.clientWidth * 0.85 + 1) p.push('an item is wider than 85% of the track');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'carousel-aria', el: 'el-carousel', sel: G('el-carousel', '[data-kit~=carousel]'), parts: ['kit/carousel.js'],
    say: 'a labelled section holding a ul; the track is focusable with a label; previous and next are named buttons',
    test: (els, h) => els.flatMap((e) => {
      const p = []; const sec = e.closest('section, [role=region]') || e;
      if (!h.name(sec) && !h.name(e)) p.push('no label');
      if (!e.querySelector('ul')) p.push('no ul of items');
      const track = e.querySelector('[tabindex="0"]');
      if (!track || !h.name(track)) p.push('the track is not focusable with a label');
      const names = [...e.querySelectorAll('button')].map(h.name);
      if (!names.some((n) => /previous|back/i.test(n)) || !names.some((n) => /next|forward/i.test(n))) p.push('no named previous and next buttons');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'drop-zone', el: 'el-drop-zone', sel: G('el-drop-zone', 'label.kit-drop'), parts: ['css/06e-drop.css', 'kit/drop.js'],
    say: 'a <label> around a native file input with an aria-label; a 2px dashed edge, radius --radius-container',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const i = e.querySelector('input[type=file]'); const p = [];
      if (e.tagName !== 'LABEL' || !i) p.push('not a label around a file input');
      else if (!(i.getAttribute('aria-label') || '').trim()) p.push('the input has no aria-label');
      if (s.borderTopStyle !== 'dashed' || !h.near(h.px(s.borderTopWidth), 2)) p.push('edge ' + s.borderTopWidth + ' ' + s.borderTopStyle);
      if (!h.near(h.px(s.borderTopLeftRadius), h.len('--radius-container', e))) p.push('radius ' + s.borderTopLeftRadius);
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'list-rows', el: 'el-list', sel: G('el-list', '.kit-list__row'), parts: ['css/13-list.css'],
    say: 'one-line rows 32-36px, two-line rows 48-56px; the title 13-14px, the subtitle 12px',
    test: (els, h) => els.filter(h.seen).flatMap((r) => {
      const H = r.getBoundingClientRect().height; const two = !!r.querySelector('.kit-list__sub') || /two/.test(r.className); const p = [];
      if (two ? !h.in(H, 48, 56) : !h.in(H, 32, 36)) p.push((two ? 'two' : 'one') + '-line row ' + H + 'px');
      const t = r.querySelector('.kit-list__title'); const s = r.querySelector('.kit-list__sub');
      if (t && !h.in(h.fs(t), 13, 14)) p.push('title ' + h.fs(t) + 'px');
      if (s && !h.near(h.fs(s), 12)) p.push('subtitle ' + h.fs(s) + 'px');
      return p.map((x) => h.where(r) + ': ' + x);
    }) },
  { tag: 'toolbar-aria', el: 'el-toolbar', sel: G('el-toolbar', '[role=toolbar]'), parts: ['kit/toolbar.js', 'kit/roving.js'],
    say: 'role="toolbar" with a name, one tab stop, ArrowRight moves; every control one height; separators decorative',
    test: (els, h) => els.flatMap((t) => {
      const p = []; const ctl = [...t.querySelectorAll('button, input, select')].filter(h.seen);
      if (!h.name(t)) p.push('no name');
      if (ctl.filter((c) => c.tabIndex >= 0).length !== 1) p.push(ctl.filter((c) => c.tabIndex >= 0).length + ' tab stops');
      if (new Set(ctl.map((c) => Math.round(c.getBoundingClientRect().height))).size > 1) p.push('controls of several heights');
      const stop = ctl.find((c) => c.tabIndex >= 0);
      if (stop) { stop.focus(); h.key(stop, 'ArrowRight'); if (document.activeElement === stop) p.push('ArrowRight does not move'); }
      if ([...t.querySelectorAll('[class*=sep]')].some((s) => s.getAttribute('aria-hidden') !== 'true' && s.getAttribute('role') !== 'separator')) p.push('a separator is not decorative');
      return p.map((x) => h.where(t) + ': ' + x);
    }) },
  { tag: 'splitter-aria', el: 'el-splitter', sel: G('el-splitter', '[data-kit~=splitter]'), parts: ['kit/splitter.js', 'css/20c-splitter.css'],
    say: 'role="separator", focusable and named, with aria-valuenow/min/max, aria-orientation and aria-controls; a col-resize or row-resize cursor; ArrowRight resizes',
    test: (els, h) => els.flatMap((e) => {
      const p = [];
      if (e.getAttribute('role') !== 'separator' || e.tabIndex < 0 || !h.name(e)) p.push('not a focusable, named role="separator"');
      for (const a of ['aria-valuenow', 'aria-valuemin', 'aria-valuemax', 'aria-orientation', 'aria-controls']) if (!e.hasAttribute(a)) p.push('no ' + a);
      if (!/(col|row)-resize/.test(h.cs(e).cursor)) p.push('cursor ' + h.cs(e).cursor);
      const was = e.getAttribute('aria-valuenow'); e.focus(); h.key(e, 'ArrowRight');
      if (e.getAttribute('aria-valuenow') === was) p.push('ArrowRight does not resize'); else h.key(e, 'ArrowLeft');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'spinner-look', el: 'el-spinner', sel: G('el-spinner', 'svg.kit-spinner'), parts: ['css/08a-loading.css'],
    say: 'an SVG ring 14-16px (20-24 for a region), already turning, aria-hidden inside a role="status" with a text label or an aria-busy control',
    test: (els, h) => els.flatMap((e) => {
      const w = h.px(h.cs(e).width); const p = []; const st = e.closest('[role=status], [aria-busy=true]');
      if (!h.in(w, 14, 16) && !h.in(w, 20, 24)) p.push(w + 'px');
      if (h.cs(e).animationName === 'none' && ![...e.querySelectorAll('*')].some((x) => h.cs(x).animationName !== 'none')) p.push('not turning');
      if (e.getAttribute('aria-hidden') !== 'true') p.push('not aria-hidden');
      if (!st || !(st.textContent.trim() || h.name(st))) p.push('not in a role="status" (or an aria-busy control) with a text label');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'theme-toggle', el: 'el-theme-toggle', sel: G('el-theme-toggle', '[data-kit~=theme-toggle]'), parts: ['kit/theme.js', 'css/19-theme-toggle.css'],
    say: 'a square icon button named for the action ("Switch to dark theme"), without aria-pressed',
    test: (els, h) => els.flatMap((e) => {
      const r = e.getBoundingClientRect(); const p = [];
      if (!h.near(r.width, r.height)) p.push(r.width + '×' + r.height);
      if (!/^Switch to (dark|light)/i.test(h.name(e))) p.push('named "' + h.name(e) + '"');
      if (e.hasAttribute('aria-pressed')) p.push('aria-pressed');
      return p.map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'toast-regions', el: 'el-toast', sel: 'body', parts: ['kit/toast.js'],
    say: 'the toast regions exist empty from page start: a role="status" one for info and success, a role="alert" one for errors',
    test: (els, h) => {
      const regions = [...document.querySelectorAll('[role=status], [role=alert], [aria-live]')].filter((r) => /toast/.test(r.className));
      const p = [];
      if (!regions.some((r) => r.getAttribute('role') === 'status' || r.getAttribute('aria-live') === 'polite')) p.push('no polite toast region at start');
      if (!regions.some((r) => r.getAttribute('role') === 'alert' || r.getAttribute('aria-live') === 'assertive')) p.push('no assertive toast region at start');
      return p;
    } },
  { tag: 'tooltip-look', el: 'el-tooltip', sel: G('el-tooltip', '[data-kit~=tooltip]'), parts: ['kit/tooltip.js', 'css/07d-tooltip.css'], trigger: true,
    say: 'on focus a role="tooltip" with an id, linked by aria-describedby; 12px text, max ~240px, pointer-events: none; the trigger keeps its aria-label',
    test: async (els, h) => (await h.each(els.slice(0, 2), async (t) => {
      const before = new Set(document.querySelectorAll('[role=tooltip]'));
      const shownFor = () => [...document.querySelectorAll('[role=tooltip]')].some((x) => h.seen(x) && !before.has(x));
      t.scrollIntoView({ block: 'center' }); t.focus({ focusVisible: true }); await h.wait(150);
      if (!shownFor()) { t.blur(); await h.wait(100); t.focus({ focusVisible: true }); await h.wait(200); }
      const linked = (x) => !!x.id && (t.getAttribute('aria-describedby') || '').split(/\s+/).includes(x.id);
      const shown = [...document.querySelectorAll('[role=tooltip]')].filter(h.seen);
      const tip = shown.find(linked) || shown.find((x) => !before.has(x));
      const looks = tip ? [
        () => !linked(tip) && 'not linked by aria-describedby',
        () => !h.in(h.fs(tip), 12, h.brand ? 14 : 12) && h.fs(tip) + 'px',
        () => tip.getBoundingClientRect().width > 241 && 'wider than 240px',
        () => h.cs(tip).pointerEvents !== 'none' && 'pointer-events ' + h.cs(tip).pointerEvents,
      ] : [() => 'focus shows no role="tooltip"'];
      const p = h.probe([...looks, () => !(t.getAttribute('aria-label') || '').trim() && !t.textContent.trim() && 'the tooltip is its only name']);
      t.blur(); await h.wait(250);
      return p;
    })) },
  // ---------- second set: looks and roles of the remaining elements ----------
  { tag: 'badge-fill', el: 'el-badge', sel: G('el-badge', '.kit-badge:not(.kit-badge--count)'), parts: ['css/09a-badge.css'],
    say: 'a soft fill (a *-soft role) or a 1px outline; never a solid saturated fill',
    test: (els, h) => els.flatMap((e) => {
      const bg = h.cs(e).backgroundColor;
      const soft = ['--accent-soft', '--danger-soft', '--warn-soft', '--ok-soft', '--info-soft', '--hover', '--active'];
      const edge = h.near(h.px(h.cs(e).borderTopWidth), 1) || /inset/.test(h.cs(e).boxShadow);
      const outline = edge && (/rgba?\(.*,\s*0\)|transparent/.test(bg) || h.anyCol(bg, ['--surface', '--bg'], e));
      return h.probe([() => !h.anyCol(bg, soft, e) && !outline && 'fill ' + bg + ' is not a soft role or an outline']).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'crumbs-fold', el: 'el-breadcrumbs', sel: G('el-breadcrumbs', 'nav button'), parts: ['kit/breadcrumbs.js'],
    say: 'the folded "…" button is named and has aria-haspopup="menu" and aria-expanded; long names truncate with the full name in title',
    test: (els, h) => els.flatMap((b) => h.probe([
      () => !h.name(b).replace(/…/g, '').trim() && 'not named',
      () => b.getAttribute('aria-haspopup') !== 'menu' && 'no aria-haspopup="menu"',
      () => !b.hasAttribute('aria-expanded') && 'no aria-expanded',
    ]).map((x) => h.where(b) + ': ' + x)) },
  { tag: 'calendar-grid', el: 'el-calendar', sel: G('el-calendar', '.kit-calendar'), parts: ['kit/calendar.js', 'css/15-calendar.css'],
    say: 'role="grid"; day buttons named with the full date, 32px with 13-14px tabular-nums numbers; today aria-current="date"; weekday names 11-12px --muted; the month title 14-16px at 600',
    test: (els, h) => els.flatMap((c) => {
      const grid = c.querySelector('[role=grid], table'); const day = c.querySelector('[role=gridcell] button, td button');
      const wd = c.querySelector('th'); const title = c.querySelector('h1, h2, h3, h4, [class*=title]');
      return h.probe([
        () => (!grid || grid.getAttribute('role') !== 'grid') && 'no role="grid"',
        () => !day && 'no day buttons',
        () => day && !/\d{4}/.test(h.name(day)) && 'day named "' + h.name(day) + '", not the full date',
        () => day && !h.near(day.getBoundingClientRect().height, 32, 1) && 'day ' + day.getBoundingClientRect().height + 'px',
        () => day && (!h.in(h.fs(day), 13, 14) || !/tabular-nums/.test(h.cs(day).fontVariantNumeric)) && 'day number ' + h.fs(day) + 'px, ' + h.cs(day).fontVariantNumeric,
        () => wd && (!h.in(h.fs(wd), 11, 12) || !h.isCol(h.cs(wd).color, '--muted', wd)) && 'weekday ' + h.fs(wd) + 'px in ' + h.cs(wd).color,
        () => title && (!h.in(h.fs(title), 14, 16) || h.fw(title) < 600) && 'title ' + h.fs(title) + 'px at ' + h.fw(title),
      ]).map((x) => h.where(c) + ': ' + x);
    }) },
  { tag: 'card-text', el: 'el-card', sel: G('el-card', '.kit-card'), parts: ['css/16b-card.css'],
    say: 'an article or li with a heading; title 14-16px at 600, body 13-14px, meta 12px --muted; never one <a> around a card that holds buttons',
    test: (els, h) => els.filter((e) => e.getAttribute('aria-busy') !== 'true' && !e.querySelector('[role=alert], [class*=skeleton], [class*=error]')).flatMap((e) => {
      const t = e.querySelector('h2, h3, h4, h5, h6'); const body = e.querySelector('p'); const meta = e.querySelector('[class*=meta]');
      return h.probe([
        () => !['ARTICLE', 'LI'].includes(e.tagName) && !e.closest('li') && 'not an article or li',
        () => !t && 'no heading',
        () => t && (!h.in(h.fs(t), 14, 16) || h.fw(t) < 600) && 'title ' + h.fs(t) + 'px at ' + h.fw(t),
        () => body && !h.in(h.fs(body), 13, h.brand ? 16 : 14) && 'body ' + h.fs(body) + 'px',
        () => meta && (!h.near(h.fs(meta), 12) || !h.isCol(h.cs(meta).color, '--muted', meta)) && 'meta ' + h.fs(meta) + 'px in ' + h.cs(meta).color,
        () => e.closest('a') && e.querySelector('button') && 'a card with buttons inside one <a>',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'card-link', pick: ':has(h2 a, h3 a, h4 a)', el: 'el-card', sel: G('el-card', '.kit-card:has(h3 a, h4 a)'), parts: ['css/16b-card.css'],
    say: 'a whole-card link stretches the title link with an absolute ::after; inner buttons sit above it',
    test: (els, h) => els.flatMap((e) => {
      const a = e.querySelector('h3 a, h4 a'); const after = h.cs(a, '::after'); const b = e.querySelector('button');
      return h.probe([
        () => (after.content === 'none' || after.position !== 'absolute') && 'the title link has no absolute ::after',
        () => b && h.cs(b).position === 'static' && 'an inner button is not lifted above the stretched link',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'carousel-ends', el: 'el-carousel', sel: G('el-carousel', '[data-kit~=carousel]'), parts: ['kit/carousel.js'],
    say: 'at the start the previous button is aria-disabled (never native disabled); the buttons sit in the head row, not over the items',
    test: (els, h) => els.flatMap((e) => {
      const btn = [...e.querySelectorAll('button')]; const prev = btn.find((b) => /previous|back/i.test(h.name(b)));
      const track = [...e.querySelectorAll('*')].find((x) => /x/.test(h.cs(x).scrollSnapType));
      const over = track && btn.some((b) => { const r = b.getBoundingClientRect(), t = track.getBoundingClientRect(); return r.top < t.bottom && r.bottom > t.top && r.left < t.right && r.right > t.left; });
      return h.probe([
        () => !prev && 'no previous button',
        () => prev && prev.disabled && 'native disabled',
        () => prev && track && track.scrollLeft < 2 && prev.getAttribute('aria-disabled') !== 'true' && 'previous is not aria-disabled at the start',
        () => over && 'a button lies over the items',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'chart-figure', el: 'el-chart', sel: G('el-chart', 'figure'), parts: ['css/14-chart.css'],
    say: 'a figure with a title or caption; legend items and bars that toggle are buttons with aria-pressed',
    test: (els, h) => els.flatMap((f) => {
      const toggles = [...f.querySelectorAll('button')].filter((b) => /bar|legend/.test(b.className));
      return h.probe([
        () => !f.querySelector('figcaption, h2, h3, h4, [class*=title]') && 'no caption or title',
        () => toggles.some((b) => !b.hasAttribute('aria-pressed')) && 'a toggle without aria-pressed',
      ]).map((x) => h.where(f) + ': ' + x);
    }) },
  { tag: 'confirm-dialog', el: 'el-confirm', sel: G('el-confirm', '#demo-confirm-danger, #demo-confirm'), parts: ['kit/dialog.js', 'css/07e-dialog.css'], trigger: true,
    say: 'role="alertdialog", aria-modal, labelled by the title and described by the body; about 420px; title 16-18px at 600; Cancel plus a button that repeats the verb, never OK or Yes',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      await h.wait(200);
      const title = document.getElementById(d.getAttribute('aria-labelledby') || '');
      const btns = [...d.querySelectorAll('button')].filter(h.seen).map(h.name);
      const p = h.probe([
        () => d.getAttribute('role') !== 'alertdialog' && 'role ' + d.getAttribute('role'),
        () => !d.matches(':modal') && d.getAttribute('aria-modal') !== 'true' && 'not modal',
        () => !title && 'not labelled by its title',
        () => !document.getElementById(d.getAttribute('aria-describedby') || '') && 'not described by its body',
        () => !h.in(d.getBoundingClientRect().width, 360, 480) && 'width ' + Math.round(d.getBoundingClientRect().width),
        () => title && (!h.in(h.fs(title), 16, 18) || h.fw(title) < 600) && 'title ' + h.fs(title) + 'px at ' + h.fw(title),
        () => !btns.includes('Cancel') && 'no Cancel',
        () => btns.some((n) => /^(ok|yes)$/i.test(n)) && 'a button named OK or Yes',
      ]);
      h.key(document.activeElement || d, 'Escape'); await h.wait(250);
      if (d.isConnected && d.open) d.close();
      return p;
    })) },
  { tag: 'date-range-panel', el: 'el-date-range', sel: G('el-date-range', '#dr-trigger'), parts: ['kit/popover.js'], trigger: true,
    say: 'the trigger names field and value; the popover holds presets and two native date fields with Apply',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      const p = h.probe([
        () => !/\S+.*\S+/.test(h.name(t)) && 'the trigger has no field and value',
        () => d.querySelectorAll('input[type=date]').length !== 2 && d.querySelectorAll('input[type=date]').length + ' native date fields',
        () => ![...d.querySelectorAll('button')].some((b) => /^apply$/i.test(b.textContent.trim())) && 'no Apply',
        () => !d.querySelector('ul button, [role=listbox] [role=option]') && 'no presets',
      ]);
      await h.close(d, t);
      return p;
    })) },
  { tag: 'dialog-panel', el: 'el-dialog', sel: G('el-dialog', '[aria-controls][data-kit~=dialog]'), parts: ['css/07e-dialog.css', 'kit/dialog.js'], trigger: true,
    say: 'the panel on --raised with the dialog shadow, its radius, shadow and backdrop drawn from tokens (never literals); body 13-14px with 16px padding; footer actions at the right',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      await h.wait(260);
      const body = d.querySelector('[class*=body]'); const foot = d.querySelector('footer, [class*=footer]');
      const shadow = () => { const p = document.createElement('span'); p.style.boxShadow = 'var(--shadow-dialog)'; d.append(p); const v = h.cs(p).boxShadow; p.remove(); return v; };
      // What the style sheets declare for the panel (or its ::backdrop): a computed value cannot tell
      // `14px` from `var(--radius-page)`, so a panel of literals passed (a test audit, 24 Nov 2026).
      const declared = (props, pseudo = '') => {
        const out = [];
        const baseOf = (s) => (pseudo ? (s.endsWith(pseudo) ? s.slice(0, -pseudo.length) || '*' : null) : (/::/.test(s) ? null : s));
        const hits = (s) => { const b = baseOf(s.trim()); try { return b !== null && d.matches(b); } catch { return false; } };
        const take = (r) => props.map((p) => r.style.getPropertyValue(p).trim()).filter(Boolean).forEach((v) => out.push(v));
        const walk = (rules) => { for (const r of rules) {
          if (r.selectorText && r.selectorText.split(',').some(hits)) take(r);
          if (r.cssRules) walk(r.cssRules);
        } };
        for (const sheet of document.styleSheets) { try { walk(sheet.cssRules); } catch { /* another origin's sheet */ } }
        return out;
      };
      const literal = (props, pseudo) => { const v = declared(props, pseudo); return v.length && v.every((x) => !/var\(--/.test(x)) ? v[v.length - 1] : ''; };
      const radius = literal(['border-radius', 'border-top-left-radius']); const drop = literal(['background', 'background-color'], '::backdrop');
      const lit = literal(['box-shadow']);
      const p = h.probe([
        () => !h.isCol(h.cs(d).backgroundColor, '--raised', d) && 'fill ' + h.cs(d).backgroundColor,
        () => h.has('--shadow-dialog', d) && h.cs(d).boxShadow !== shadow() && 'shadow is not --shadow-dialog',
        () => radius && 'radius ' + radius + ' is a literal, not --radius-page',
        () => lit && lit !== 'none' && 'shadow ' + lit + ' is a literal, not --shadow-dialog',
        () => drop && 'backdrop ' + drop + ' is a literal, not one shared --backdrop',
        () => body && (!h.in(h.fs(body), 13, 14) || !h.near(h.px(h.cs(body).paddingLeft), 16)) && 'body ' + h.fs(body) + 'px, padding ' + h.cs(body).paddingLeft,
        () => foot && !/end|right|flex-end/.test(h.cs(foot).justifyContent) && 'footer actions not at the right',
      ]);
      await h.close(d);
      return p;
    })) },
  { tag: 'disclosure-head', el: 'el-disclosure', sel: G('el-disclosure', 'button[aria-expanded][aria-controls]'), parts: ['css/10d-disclosure.css'],
    say: 'the chevron first and turned when open; the header is the only child of a heading, in the normal Tab order',
    test: (els, h) => els.flatMap((b) => {
      const svg = b.querySelector('svg'); const head = b.parentElement;
      return h.probe([
        () => (!svg || b.firstElementChild !== svg) && 'no chevron at the start',
        () => svg && b.getAttribute('aria-expanded') === 'true' && h.cs(svg).transform === 'none' && 'the chevron does not turn when open',
        () => (!/^H[2-6]$/.test(head.tagName) || head.children.length !== 1) && 'not the only child of a heading',
        () => b.tabIndex < 0 && 'not in the Tab order',
      ]).map((x) => h.where(b) + ': ' + x);
    }) },
  { tag: 'drawer-panel', el: 'el-drawer', sel: G('el-drawer', '[aria-controls="drw-1"]'), parts: ['css/07f-drawer.css', 'kit/dialog.js'], trigger: true,
    say: 'a side drawer 285-360px wide, capped at 100vw - 24px; a close button in its header; the toggle names it with aria-controls',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      await h.wait(350);
      const w = d.getBoundingClientRect().width;
      const p = h.probe([
        () => !h.in(w, 285, Math.min(360, innerWidth - 24)) && 'width ' + Math.round(w),
        () => ![...d.querySelectorAll('[class*=header] button')].some((b) => h.name(b) === 'Close') && 'no close button in the header',
      ]);
      await h.close(d);
      return p;
    })) },
  { tag: 'empty-state', el: 'el-empty-state', sel: G('el-empty-state', '.kit-empty'), parts: ['css/08c-empty-error.css'],
    say: 'a title 14-16px at 600, one sentence of body 13px --muted, at most one action, no card of its own',
    test: (els, h) => els.flatMap((e) => {
      const t = e.querySelector('[class*=title]'); const b = e.querySelector('[class*=body]'); const s = h.cs(e);
      return h.probe([
        () => t && (!h.in(h.fs(t), 14, 16) || h.fw(t) < 600) && 'title ' + h.fs(t) + 'px at ' + h.fw(t),
        () => b && (!h.near(h.fs(b), 13) || !h.isCol(h.cs(b).color, '--muted', b)) && 'body ' + h.fs(b) + 'px in ' + h.cs(b).color,
        () => e.querySelectorAll('button').length > 1 && e.querySelectorAll('button').length + ' actions',
        () => h.px(s.borderTopWidth) > 0 && s.boxShadow !== 'none' && 'a card of its own',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  // An empty state (p.kit-empty, .empty) under the same project selector is no banner (a test audit, 24 Nov 2026).
  { tag: 'error-banner', el: 'el-error-state', sel: G('el-error-state', '.kit-banner:not(.kit-banner--inverted)'), skip: '[class*=empty], [class*=empty] *', parts: ['css/08c-empty-error.css'],
    say: 'a banner in the flow: an icon plus a word, a soft status fill (solid only for the strong tier), no shadow; the message 13px; an error has a recovery button',
    test: (els, h) => els.flatMap((e) => {
      const msg = e.querySelector('[class*=msg]');
      const fills = /solid/.test(e.className) ? ['--danger', '--warn', '--ok', '--accent'] : ['--danger-soft', '--warn-soft', '--ok-soft', '--accent-soft'];
      return h.probe([
        () => !e.querySelector('svg') && 'no icon',
        () => !e.querySelector('strong, b') && 'no word saying what it is',
        () => !h.anyCol(h.cs(e).backgroundColor, fills, e) && 'fill ' + h.cs(e).backgroundColor + ' is not a status role',
        () => h.cs(e).boxShadow !== 'none' && 'a shadow',
        () => msg && !h.in(h.fs(msg), 13, h.brand ? 14 : 13) && 'message ' + h.fs(msg) + 'px',
        () => /danger/.test(e.className) && !e.querySelector('button') && 'an error without a recovery button',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'field-help', el: 'el-text-field', sel: G('el-text-field', '.kit-field__help, .kit-field__error'), parts: ['css/04a-field.css'],
    say: 'help text 12px --muted under the box; error text 12px --danger with an icon or word (a field leads to its messages by aria-describedby)',
    // A label, or text only for assistive tech (an sr-only description), is no help text under the
    // box (a test audit, 24 Nov 2026).
    test: (els, h) => els.flatMap((x) => (x.matches('input, select, textarea') ? (x.getAttribute('aria-describedby') || '').split(/\s+/).map((id) => document.getElementById(id)).filter(Boolean) : [x]))
      .filter((e) => h.seen(e) && !h.srOnly(e) && e.tagName !== 'LABEL' && !e.closest('label, legend')).flatMap((e) => {
      const err = /error|invalid/.test(e.className) || e.getAttribute('role') === 'alert';
      return h.probe([
        () => !h.near(h.fs(e), 12) && h.fs(e) + 'px',
        () => !h.isCol(h.cs(e).color, err ? '--danger' : '--muted', e) && 'colour ' + h.cs(e).color + ', want ' + (err ? '--danger' : '--muted'),
        () => err && !e.querySelector('svg') && !/\w+:/.test(e.textContent) && 'an error without an icon or word',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'field-rest', pick: 'input, textarea', el: 'el-text-field', sel: G('el-text-field', 'input.kit-input, textarea.kit-input'), parts: ['css/04a-field.css'],
    say: 'min-width 0 and max-width 100%; focus never changes the border width or the box; a textarea of 3 rows or more that resizes vertically',
    // What the line guards is the shift: a border that thickens on focus. An outline never moves
    // layout, so asking for one reserved at rest failed fields that keep their border (a test audit, 24 Nov 2026).
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e);
      const edge = () => { const c = h.cs(e); const r = e.getBoundingClientRect(); return [c.borderTopWidth, c.borderRightWidth, c.borderBottomWidth, c.borderLeftWidth, Math.round(r.width), Math.round(r.height)].join(' '); };
      const shift = () => { if (e.readOnly || e.disabled) return false; const was = document.activeElement; const rest = edge(); e.focus({ preventScroll: true }); const on = edge();
        if (was && was !== e && was.focus) was.focus({ preventScroll: true }); else e.blur(); return rest !== on && 'focus changes the border or the box (' + rest + ' to ' + on + ')'; };
      return h.probe([
        () => s.minWidth !== '0px' && s.minWidth !== 'auto' && 'min-width ' + s.minWidth,
        () => e.getBoundingClientRect().width > e.parentElement.getBoundingClientRect().width + 1 && 'wider than its container (max-width ' + s.maxWidth + ')',
        shift,
        () => e.tagName === 'TEXTAREA' && e.rows < 3 && e.rows + ' rows',
        () => e.tagName === 'TEXTAREA' && s.resize !== 'vertical' && 'resize ' + s.resize,
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'field-disabled', pick: '[aria-disabled=true]', el: 'el-text-field', sel: G('el-text-field', 'input[aria-disabled=true], textarea[aria-disabled=true]'), parts: ['kit/guard.js', 'css/04a-field.css'],
    say: 'a disabled field is readonly + aria-disabled and stays focusable, never native disabled',
    test: (els, h) => els.flatMap((e) => h.probe([
      () => e.disabled && 'native disabled',
      () => e.tabIndex < 0 && 'not focusable',
      () => e.getAttribute('aria-disabled') === 'true' && !e.readOnly && 'aria-disabled but not readonly',
    ]).map((x) => h.where(e) + ': ' + x)) },
  { tag: 'number-field', pick: ':has(input)', el: 'el-text-field', sel: G('el-text-field', '.kit-number'), parts: ['kit/number.js', 'css/04d-number.css'],
    say: 'role="spinbutton" with aria-valuenow (and aria-valuemin/max at its bounds), a numeric inputmode, never type="number"; the steppers are not Tab stops; ArrowUp steps',
    test: (els, h) => els.flatMap((w) => {
      const i = w.querySelector('input'); const steps = [...w.querySelectorAll('button')];
      // Steps either way (a field at a bound only moves one way) and puts the value back.
      const stepped = () => { const was = i.value; i.focus(); for (const [k, back] of [['ArrowUp', 'ArrowDown'], ['ArrowDown', 'ArrowUp']]) { h.key(i, k); if (i.value !== was) { h.key(i, back); return false; } } return true; };
      return h.probe([
        () => !i && 'no input',
        () => i && i.getAttribute('role') !== 'spinbutton' && 'not role="spinbutton"',
        () => i && i.value && !i.hasAttribute('aria-valuenow') && 'no aria-valuenow',
        () => i && (i.hasAttribute('min') || i.dataset.min) && !i.hasAttribute('aria-valuemin') && 'a minimum without aria-valuemin',
        () => i && i.type === 'number' && 'type="number"',
        () => i && !/decimal|numeric/.test(i.inputMode) && 'inputmode ' + i.inputMode,
        () => steps.some((b) => b.tabIndex >= 0) && 'a stepper is a Tab stop',
        () => i && i.getAttribute('aria-disabled') !== 'true' && !i.readOnly && stepped() && 'the arrow keys do not step',
      ]).map((x) => h.where(w) + ': ' + x);
    }) },
  { tag: 'hold-button', el: 'el-hold-button', sel: G('el-hold-button', '.kit-hold-button'), parts: ['css/02c-hold-button.css', 'kit/hold.js'],
    say: 'the label names the gesture ("Hold to …"), described by aria-describedby; the fill grows by transform, never width',
    test: (els, h) => els.flatMap((b) => {
      const fill = b.querySelector('[class*=fill]');
      return h.probe([
        () => !/^hold\b/i.test(b.textContent.trim()) && 'label "' + b.textContent.trim().slice(0, 24) + '" does not name the gesture',
        () => b.getAttribute('aria-disabled') !== 'true' && !document.getElementById((b.getAttribute('aria-describedby') || '').split(/\s+/)[0]) && 'the hold is not described',
        () => fill && /width/.test(h.cs(fill).transitionProperty) && 'the fill transitions width',
        () => fill && h.cs(fill).transform === 'none' && 'the fill is not drawn by transform',
      ]).map((x) => h.where(b) + ': ' + x);
    }) },
  { tag: 'list-structure', el: 'el-list', sel: G('el-list', 'ul.kit-list:not([data-kit~=reorder])'), parts: ['css/13-list.css'],
    say: 'a ul of li rows (or a listbox of options); each row is one link or button; the subtitle 12px --muted 4-6px below the title',
    test: (els, h) => els.filter((l) => l.getAttribute('aria-busy') !== 'true').flatMap((l) => {
      const rows = [...l.querySelectorAll(':scope > li')].filter((li) => h.seen(li) && !/section/.test(li.className));
      // The row target spans most of the row; actions beside it (or behind a swipe) are smaller.
      const targets = (li) => [...li.querySelectorAll('a, button')].filter((x) => h.seen(x) && x.getBoundingClientRect().width >= li.getBoundingClientRect().width * 0.6).length;
      const one = rows.filter((li) => targets(li) !== 1 && !li.matches('[role=option]')).length;
      const r = l.querySelector('[class*=sub]'); const t = r && r.parentElement.querySelector('[class*=title]');
      return h.probe([
        () => !rows.length && 'no li rows',
        () => one && one + ' row(s) not one link or button',
        () => r && (!h.near(h.fs(r), 12) || !h.isCol(h.cs(r).color, '--muted', r)) && 'subtitle ' + h.fs(r) + 'px in ' + h.cs(r).color,
        () => r && t && !h.in(r.getBoundingClientRect().top - t.getBoundingClientRect().bottom, 0, 6.5) && 'subtitle ' + Math.round(r.getBoundingClientRect().top - t.getBoundingClientRect().bottom) + 'px below the title',
      ]).map((x) => h.where(l) + ': ' + x);
    }) },
  { tag: 'menu-panel', el: 'el-menu', sel: G('el-menu', '[aria-haspopup=menu]'), parts: ['css/07c-menu.css', 'kit/menu.js'], trigger: true,
    say: 'the panel on --raised; shortcuts right-aligned in --muted with tabular-nums; destructive rows last',
    test: async (els, h) => (await h.each(els, async (t) => {
      const m = await h.openFor(t); if (!m) return ['nothing opened'];
      const kbd = m.querySelector('[class*=kbd], kbd'); const rows = [...m.querySelectorAll('[role^=menuitem]')];
      const danger = rows.findIndex((r) => /danger/.test(r.className));
      const p = h.probe([
        () => !h.isCol(h.cs(m).backgroundColor, '--raised', m) && 'fill ' + h.cs(m).backgroundColor,
        () => kbd && (!h.isCol(h.cs(kbd).color, '--muted', kbd) || !/tabular-nums/.test(h.cs(kbd).fontVariantNumeric)) && 'shortcut in ' + h.cs(kbd).color + ', ' + h.cs(kbd).fontVariantNumeric,
        () => kbd && kbd.getBoundingClientRect().right < kbd.closest('[role^=menuitem]').getBoundingClientRect().right - 16 && 'shortcut not at the right',
        () => danger >= 0 && rows.slice(danger + 1).some((r) => !/danger/.test(r.className)) && 'a destructive row before others',
      ]);
      await h.close(m, t);
      return p;
    })) },
  { tag: 'meta-values', el: 'el-metadata-list', sel: G('el-metadata-list', 'dl'), parts: ['kit/metadata.js', 'css/16d-metadata.css'],
    say: 'copy buttons named with what they copy; an empty value is a dash read as "Not set"; Show all is a button with aria-expanded',
    test: (els, h) => els.flatMap((dl) => {
      const copies = [...dl.querySelectorAll('button')].filter((b) => /copy/i.test(b.className + b.getAttribute('aria-label')));
      const empty = [...dl.querySelectorAll('dd')].filter((d) => /^[—–-]$/.test(d.textContent.trim()));
      const more = dl.parentElement.querySelector('button[aria-expanded]');
      return h.probe([
        () => copies.some((b) => !/^Copy \S/.test(h.name(b))) && 'a copy button not named "Copy <what>"',
        () => empty.some((d) => !/not set/i.test(d.querySelector('.sr-only, [aria-label]')?.textContent + d.getAttribute('aria-label') + (d.querySelector('[aria-label]')?.getAttribute('aria-label') || ''))) && 'an empty value not read as "Not set"',
        () => dl.dataset.show && !more && 'no Show all button with aria-expanded',
      ]).map((x) => h.where(dl) + ': ' + x);
    }) },
  { tag: 'multi-select', el: 'el-multi-select', sel: G('el-multi-select', '#ms-trigger'), parts: ['kit/multi.js', 'kit/popover.js'], trigger: true,
    say: 'the trigger summarises ("Status: All") with aria-haspopup and aria-expanded; the list is a group of check boxes (or aria-multiselectable); rows 32-36px of 13-14px',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      const boxes = [...d.querySelectorAll('input[type=checkbox], [role=option]')].filter(h.seen);
      const row = boxes[0] && (boxes[0].closest('label, [role=option]') || boxes[0]);
      const p = h.probe([
        () => !/:/.test(t.textContent) && 'the trigger does not summarise "Field: value"',
        () => (!t.hasAttribute('aria-haspopup') || t.getAttribute('aria-expanded') !== 'true') && 'no aria-haspopup with aria-expanded="true" while open',
        () => !boxes.length && !d.querySelector('[aria-multiselectable=true]') && 'no check boxes or multiselectable list',
        () => row && (!h.in(row.getBoundingClientRect().height, 32, 36) || !h.in(h.fs(row), 13, 14)) && 'row ' + row.getBoundingClientRect().height + 'px of ' + h.fs(row) + 'px',
      ]);
      await h.close(d, t);
      return p;
    })) },
  { tag: 'pager-range', el: 'el-pagination', sel: G('el-pagination', 'nav.kit-pagination:not([data-variant=compact])'), parts: ['kit/pagination.js', 'css/10e-pagination.css'],
    say: 'the range text ("21–40 of 312") at the start, 12-13px --muted, tabular-nums, with an en dash',
    test: (els, h) => els.flatMap((e) => {
      const r = [...e.querySelectorAll('*')].find((x) => x.children.length === 0 && /\d\s*–\s*\d/.test(x.textContent));
      return h.probe([
        () => !r && 'no range text with an en dash',
        () => r && (!h.in(h.fs(r), 12, 13) || !h.isCol(h.cs(r).color, '--muted', r)) && 'range ' + h.fs(r) + 'px in ' + h.cs(r).color,
        () => r && !/tabular-nums/.test(h.cs(r).fontVariantNumeric) && 'range not tabular-nums',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'popover-panel', el: 'el-popover', sel: G('el-popover', '[data-kit~=popover][aria-controls]'), parts: ['css/07b-popover.css', 'kit/popover.js'], trigger: true,
    say: 'the panel on --raised; 12px padding; body 13px (14 brand); the title 14px at 600',
    test: async (els, h) => (await h.each(els, async (t) => {
      const d = await h.openFor(t); if (!d) return ['nothing opened'];
      const title = d.querySelector('[class*=title]'); const body = d.querySelector('[class*=body]') || d;
      const p = h.probe([
        () => !h.isCol(h.cs(d).backgroundColor, '--raised', d) && 'fill ' + h.cs(d).backgroundColor,
        () => !h.near(Math.max(h.px(h.cs(body).paddingLeft), h.px(h.cs(d).paddingLeft)), 12) && 'padding ' + h.cs(d).paddingLeft + ' / ' + h.cs(body).paddingLeft,
        () => title && (!h.near(h.fs(title), 14) || h.fw(title) < 600) && 'title ' + h.fs(title) + 'px at ' + h.fw(title),
      ]);
      await h.close(d, t);
      return p;
    })) },
  { tag: 'progress-label', el: 'el-progress', sel: G('el-progress', '.kit-progress'), parts: ['css/08b-progress.css'],
    say: 'a label saying what is happening and a value in words, 12px, in tabular-nums',
    test: (els, h) => els.flatMap((e) => {
      const l = e.querySelector('[class*=label]'); const v = e.querySelector('[class*=value]');
      return h.probe([
        () => !l && 'no label',
        () => v && (!h.in(h.fs(v), 12, h.brand ? 14 : 12) || !/tabular-nums/.test(h.cs(v).fontVariantNumeric)) && 'value ' + h.fs(v) + 'px, ' + h.cs(v).fontVariantNumeric,
        () => l && !h.in(h.fs(l), 12, h.brand ? 14 : 12) && 'label ' + h.fs(l) + 'px',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'search-field', el: 'el-search-box', sel: G('el-search-box', '.kit-search:not([inert])'), parts: ['css/06a-search.css'],
    say: 'a text field with a leading search icon that is aria-hidden, and a label',
    test: (els, h) => els.flatMap((e) => {
      const i = e.querySelector('input'); const svg = e.querySelector('svg');
      return h.probe([
        () => !i && 'no input',
        () => (!svg || svg.getAttribute('aria-hidden') !== 'true') && 'no aria-hidden search icon',
        () => svg && i && svg.getBoundingClientRect().left > i.getBoundingClientRect().left + 24 && 'the icon is not leading',
        () => i && !h.name(i) && !i.labels?.length && 'no label',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'segment-items', el: 'el-segmented', sel: G('el-segmented', '.kit-segmented'), parts: ['css/03-segmented.css'],
    say: 'segment radius = track radius - padding; the selected one on --raised or --accent-soft and heavier, never colour alone',
    test: (els, h) => els.flatMap((e) => {
      const items = [...e.querySelectorAll('[role=radio]')]; const on = items.find((i) => i.getAttribute('aria-checked') === 'true'); const off = items.find((i) => i !== on);
      const inner = on && h.px(h.cs(e).borderTopLeftRadius) - h.px(h.cs(e).paddingTop);
      // The selected fill is the segment's own, or a moving indicator's behind it. Only the weight was
      // measured, so an ink-filled segment passed "--raised or --accent-soft" (a test audit, 24 Nov 2026).
      const clear = (c) => /^(transparent|rgba\(0, 0, 0, 0\))$/.test(c);
      const ind = e.querySelector('[class*=indicator]');
      const fillEl = on && (clear(h.cs(on).backgroundColor) && ind ? ind : on);
      return h.probe([
        () => !items.length && 'no role="radio" segments',
        () => on && !h.near(h.px(h.cs(on).borderTopLeftRadius), inner, 1) && 'segment radius ' + h.cs(on).borderTopLeftRadius + ', want ' + inner + 'px',
        () => on && off && off.textContent.trim() && h.fw(on.querySelector('span') || on) <= h.fw(off.querySelector('span') || off) && 'the selected label is not heavier',
        () => fillEl && !h.anyCol(h.cs(fillEl).backgroundColor, ['--raised', '--accent-soft'], fillEl) && 'the selected fill ' + h.cs(fillEl).backgroundColor + ' is not --raised or --accent-soft',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'segment-icon', el: 'el-segmented', sel: G('el-segmented', '.kit-segmented'), parts: ['css/03-segmented.css'],
    say: 'an icon-only segment is square and has a label',
    test: (els, h) => {
      // A group with no icon-only segment has nothing to measure: n/a, never a pass (a test audit,
      // 24 Nov 2026: "Icon-only segments are square" passed on an app that has none).
      const iconOnly = els.flatMap((e) => [...e.querySelectorAll('[role=radio]')].filter((i) => !i.textContent.trim()));
      if (!iconOnly.length) return { na: 'n/a: no icon-only segment' };
      return iconOnly.filter((i) => !h.near(i.getBoundingClientRect().width, i.getBoundingClientRect().height, 1) || !h.name(i))
        .map((i) => h.where(i) + ': an icon-only segment not square with a label (' + Math.round(i.getBoundingClientRect().width) + '×' + Math.round(i.getBoundingClientRect().height) + ')');
    } },
  { tag: 'switch-look', pick: ':not([aria-disabled=true])', el: 'el-switch', sel: G('el-switch', '.kit-switch:not([aria-disabled=true])'), parts: ['css/05b-switch.css'],
    say: 'off track --border-strong, on track --accent; the knob moves (position carries the state); the label 13-14px',
    test: (els, h) => els.flatMap((e) => {
      const on = e.getAttribute('aria-checked') === 'true'; const lab = document.getElementById((e.getAttribute('aria-labelledby') || '').split(/\s+/)[0]);
      const knob = h.cs(e, '::after').content !== 'none' ? h.cs(e, '::after') : h.cs(e, '::before');
      return h.probe([
        () => !h.isCol(h.cs(e).backgroundColor, on ? '--accent' : '--border-strong', e) && 'track ' + h.cs(e).backgroundColor + ' while ' + (on ? 'on' : 'off'),
        () => on && knob.transform === 'none' && h.px(knob.left) < 4 && 'the knob does not move when on',
        () => lab && !h.in(h.fs(lab), 13, h.brand ? 16 : 14) && 'label ' + h.fs(lab) + 'px',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'table-rows', el: 'el-table', sel: G('el-table', 'table'), parts: ['css/12-table.css'],
    say: 'rows 34px (28 dense); the first and last cell 12px or more from the edge; no outer border; the sort arrow an SVG after the title',
    test: (els, h) => els.flatMap((t) => {
      const row = [...t.querySelectorAll('tbody tr')].find((r) => h.seen(r) && r.cells.length > 1); const dense = /dense/.test(t.className);
      const sort = t.querySelector('thead button');
      const first = row && row.cells[0]; const last = row && row.cells[row.cells.length - 1];
      return h.probe([
        () => row && !h.near(row.getBoundingClientRect().height, dense ? 28 : 34, 1) && 'row ' + row.getBoundingClientRect().height + 'px',
        () => first && h.px(h.cs(first).paddingLeft) < 12 && 'first cell ' + h.cs(first).paddingLeft + ' from the edge',
        () => last && h.px(h.cs(last).paddingRight) < 12 && 'last cell ' + h.cs(last).paddingRight + ' from the edge',
        () => ['Top', 'Left', 'Right'].some((k) => h.px(h.cs(t)['border' + k + 'Width']) > 0) && 'an outer border',
        () => sort && (!sort.querySelector('svg') || sort.lastElementChild !== sort.querySelector('svg')) && 'the sort arrow is not an SVG after the title',
      ]).map((x) => h.where(t) + ': ' + x);
    }) },
  { tag: 'tags-chips', el: 'el-tag-input', sel: G('el-tag-input', '.kit-tags'), parts: ['css/06b-tags.css', 'kit/tags.js'],
    say: 'the tags render as a list of chips on a soft fill with 11px text, each with a remove button; the wrapper rings on focus-within',
    test: (els, h) => els.flatMap((e) => {
      const chips = [...e.querySelectorAll('.kit-chip, [class*=chip]')].filter((c) => c.parentElement.tagName === 'LI');
      const soft = ['--accent-soft', '--hover'];
      return h.probe([
        () => !e.querySelector('ul, ol') && 'tags are not a list',
        () => !chips.length && 'no chips in list items',
        () => chips.some((c) => !h.anyCol(h.cs(c).backgroundColor, soft, e)) && 'a chip not on --accent-soft or --hover',
        () => chips.some((c) => !h.near(h.fs(c), 11)) && 'chip text not 11px',
        () => chips.some((c) => !c.querySelector('button')) && 'a chip without a remove button',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'toast-look', el: 'el-toast', sel: G('el-toast', '.kit-toast'), parts: ['css/07h-toast.css'],
    say: 'on --raised with a 1px edge and radius --radius-container, at most ~420px; 13px text; an icon and a word; at most one action plus dismiss',
    test: (els, h) => els.flatMap((e) => {
      const s = h.cs(e); const msg = e.querySelector('[class*=msg]'); const actions = [...e.querySelectorAll('button')].filter((b) => !/dismiss|close/i.test(h.name(b)));
      return h.probe([
        () => !h.near(h.px(s.borderTopWidth), 1) && 'edge ' + s.borderTopWidth,
        () => !h.near(h.px(s.borderTopLeftRadius), h.len('--radius-container', e)) && 'radius ' + s.borderTopLeftRadius,
        () => e.getBoundingClientRect().width > 421 && 'width ' + Math.round(e.getBoundingClientRect().width),
        () => msg && !h.in(h.fs(msg), 13, h.brand ? 14 : 13) && 'text ' + h.fs(msg) + 'px',
        () => !e.querySelector('svg') && 'no icon',
        () => actions.length > 1 && actions.length + ' actions',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'toolbar-groups', el: 'el-toolbar', sel: G('el-toolbar', '[role=toolbar]'), parts: ['css/20b-toolbar.css', 'kit/toolbar.js'],
    say: 'groups split by a 1px --border separator; every icon button has an aria-label; a More button has aria-haspopup="menu" and aria-expanded',
    test: (els, h) => els.flatMap((t) => {
      const seps = [...t.querySelectorAll('[class*=sep]')].filter(h.seen); const more = [...t.querySelectorAll('button')].find((b) => /^more/i.test(h.name(b)));
      return h.probe([
        () => seps.some((s) => !h.near(s.getBoundingClientRect().width, 1) || !h.isCol(h.cs(s).backgroundColor, '--border', s)) && 'a separator is not a 1px --border line',
        () => [...t.querySelectorAll('button')].some((b) => !b.textContent.trim() && !(b.getAttribute('aria-label') || '').trim()) && 'an icon button without aria-label',
        () => more && (more.getAttribute('aria-haspopup') !== 'menu' || !more.hasAttribute('aria-expanded')) && 'More has no aria-haspopup="menu" with aria-expanded',
      ]).map((x) => h.where(t) + ': ' + x);
    }) },
  { tag: 'tree-states', el: 'el-tree', sel: G('el-tree', '[role=tree]'), parts: ['css/11-tree.css'],
    say: 'the selected row on --accent-soft, inset and rounded --radius-inner; leaves keep the chevron slot so labels align',
    test: (els, h) => els.flatMap((t) => {
      const sel = t.querySelector('[role=treeitem][aria-selected=true] > [class*=row]');
      const toggles = [...t.querySelectorAll(':scope > [role=treeitem] > [class*=row] > [class*=toggle]')].map((x) => Math.round(x.getBoundingClientRect().width));
      return h.probe([
        () => sel && !h.isCol(h.cs(sel).backgroundColor, '--accent-soft', sel) && 'selected fill ' + h.cs(sel).backgroundColor,
        () => sel && !h.near(h.px(h.cs(sel).borderTopLeftRadius), h.len('--radius-inner', sel)) && 'selected radius ' + h.cs(sel).borderTopLeftRadius,
        () => new Set(toggles).size > 1 && 'chevron slots of several widths: ' + [...new Set(toggles)].join('/'),
      ]).map((x) => h.where(t) + ': ' + x);
    }) },
  { tag: 'nav-current', el: 'el-app-shell', sel: '#el-app-shell .kit-nav, #el-splitter .kit-nav', parts: ['css/20-app-shell.css'],
    say: 'the current view aria-current="page" on --accent-soft in --ink, in the nav or in the menu or dialog its button opens; nav text 13-14px on one line',
    test: async (els, h) => {
      // The gallery names its nav lists; a project names its shell (#root), whose nav may be a list in
      // the page or a button that opens the list of views (a workspace switcher dialog).
      const lists = els.filter((n) => n.matches('nav, [role=navigation], .kit-nav'));
      // An app with no view nav (only side-panel tabs, or one view) has nothing to mark current: n/a.
      if (!lists.length && !h.viewNavs(els[0]).length) return { na: 'n/a: no view nav in the app (only tabs or one view): nothing to mark current' };
      const inLists = () => ({ items: lists.flatMap((n) => [...n.querySelectorAll('a, button')].filter(h.seen)), cur: lists.map((n) => n.querySelector('[aria-current=page]')).find(Boolean) });
      // v: the named lists, else the nav found through the shell (null when none has a current view).
      const v = lists.length ? inLists() : await h.navView(els[0]);
      // A shell view with no current item (navView closed what it opened) that no nav link leads to
      // (a landing page, a 404) has nothing to mark; the named lists always give a v.
      if (!v && h.offNav(els[0])) return { na: 'n/a: this view is not a destination in the nav (no nav link leads here): nothing to mark current' };
      const { items = [], cur, overlay, trigger } = v || {};
      const colours = (c) => h.isCol(h.cs(c).backgroundColor, '--accent-soft', c) && h.isCol(h.cs(c).color, '--ink', c);
      const wraps = (a) => h.cs(a).whiteSpace !== 'nowrap' && a.getBoundingClientRect().height > h.fs(a) * 2.6;
      // Type and wrapping hold for a nav list in the page; a switcher's cards carry a description line.
      const inPage = !overlay;
      const p = h.probe([
        () => !cur && (v ? 'no aria-current="page"' : 'no nav with a current view, in the page or in the menu or dialog its button opens'),
        () => cur && !colours(cur) && 'current ' + h.cs(cur).backgroundColor + ' / ' + h.cs(cur).color,
        () => inPage && items.some((a) => !h.in(h.fs(a), 13, 14)) && 'nav text off 13-14px',
        () => inPage && items.some(wraps) && 'a nav item wraps',
      ]);
      if (overlay) await h.close(overlay, trigger);
      return p.map((x) => h.where(lists[0] || els[0]) + ': ' + x);
    } },
  { tag: 'shell-landmarks', el: 'el-app-shell', sel: '#el-app-shell .kit-shell', parts: ['css/20-app-shell.css'],
    say: 'header, a labelled nav and one main landmark (views kept mounted while hidden carry hidden); the header height one --topbar value',
    test: (els, h) => els.flatMap((s) => {
      // Only landmarks in the accessibility tree count: a hidden view's header, nav or main does not.
      const head = [...s.querySelectorAll('header')].find(h.exposed);
      const navs = [...s.querySelectorAll('nav, [role=navigation]')].filter(h.exposed);
      const mains = [...s.querySelectorAll('main, [role=main]')].filter(h.exposed);
      // An app with no view nav (only side-panel tabs) needs no labelled nav; any nav it has does.
      const noNav = !navs.length && !h.viewNavs(s).length;
      return h.probe([
        () => !head && 'no header',
        () => !noNav && !navs.some((n) => n.getAttribute('aria-label') || n.getAttribute('aria-labelledby')) && 'no labelled nav',
        // Inside a page that has its own main (a demo frame), the shell's main is the region named for it.
        () => !mains.length && !(s.closest('main') && s.querySelector('[class*=__main]')) && 'no main',
        () => mains.length > 1 && mains.length + ' main landmarks exposed: a view kept mounted while another shows needs the hidden attribute',
        () => head && h.len('--topbar', head) && !h.near(head.getBoundingClientRect().height, h.len('--topbar', head), 1) && 'header ' + head.getBoundingClientRect().height + 'px, --topbar ' + h.len('--topbar', head),
      ]).map((x) => h.where(s) + ': ' + x);
    }) },
  { tag: 'avatar-stack', el: 'el-avatar', sel: G('el-avatar', '.kit-avatar-stack'), parts: ['css/17-avatar.css'],
    say: 'a stack overlaps by about a quarter with a --surface ring and ends in "+n"',
    test: (els, h) => els.flatMap((s) => {
      const av = [...s.children].filter(h.seen); const a = av[0] && av[0].getBoundingClientRect(); const b = av[1] && av[1].getBoundingClientRect();
      const overlap = a && b ? (a.right - b.left) / a.width : 0;
      return h.probe([
        () => av.length < 2 && 'fewer than two avatars',
        () => av.length > 1 && !h.in(overlap, 0.15, 0.35) && 'overlap ' + Math.round(overlap * 100) + '%',
        () => av[1] && !h.isCol(h.cs(av[1]).borderTopColor, '--surface', av[1]) && 'no --surface ring',
        () => !/^\+\d+$/.test(av[av.length - 1]?.textContent.trim() || '') && 'does not end in "+n"',
      ]).map((x) => h.where(s) + ': ' + x);
    }) },
  { tag: 'splitter-bar', el: 'el-splitter', sel: G('el-splitter', '[data-kit~=splitter]'), parts: ['css/20c-splitter.css'],
    say: 'the bar at least 6px across, drawn as a 1px --border hairline, its hit area widened by a pseudo-element',
    test: (els, h) => els.flatMap((e) => {
      const r = e.getBoundingClientRect(); const across = Math.min(r.width, r.height);
      const hit = [h.cs(e, '::before'), h.cs(e, '::after')].some((p) => p.content !== 'none' && p.position === 'absolute');
      return h.probe([
        () => across < 5.5 && 'bar ' + across + 'px across',
        () => !hit && 'no pseudo-element hit area',
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'stepper-look', el: 'el-stepper', sel: G('el-stepper', '.kit-stepper'), parts: ['css/10b-stepper.css'],
    say: 'numbered 24px markers in an ordered list; labels 13-14px, marker numbers 12px; the current label --ink at 600',
    test: (els, h) => els.flatMap((e) => {
      const marks = [...e.querySelectorAll('[class*=marker]')].filter(h.seen); const cur = e.querySelector('[aria-current=step] [class*=label]');
      const lab = e.querySelector('[class*=label]'); const num = e.querySelector('[class*=num]');
      return h.probe([
        () => !e.querySelector('ol') && 'no ordered list',
        () => marks.some((m) => !h.near(m.getBoundingClientRect().width, 24, 1)) && 'a marker not 24px',
        () => lab && !h.in(h.fs(lab), 13, 14) && 'label ' + h.fs(lab) + 'px',
        () => num && !h.near(h.fs(num), 12) && 'marker number ' + h.fs(num) + 'px',
        () => cur && (!h.isCol(h.cs(cur).color, '--ink', cur) || h.fw(cur) < 600) && 'current label ' + h.cs(cur).color + ' at ' + h.fw(cur),
      ]).map((x) => h.where(e) + ': ' + x);
    }) },
  { tag: 'skip-link', el: 'el-app-shell', sel: 'body', parts: ['css/00b-base.css'],
    say: 'the first focusable element is a link to main ("Skip to content"), out of view until it is focused',
    test: async (els, h) => {
      if (h.modalOpen()) return null; // a modal is open in this view: judged in the views without one
      // Page-level: the selector only says the page has an app shell; the skip link belongs to the document.
      const visible = (e) => h.cs(e).display !== 'none' && h.cs(e).visibility !== 'hidden' && !e.closest('[inert], [hidden]');
      const first = [...document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')].find((e) => e.tabIndex >= 0 && !e.disabled && visible(e));
      const href = first && first.tagName === 'A' ? first.getAttribute('href') || '' : '';
      const target = href.startsWith('#') ? document.getElementById(href.slice(1)) : null;
      const out = (e) => { const r = e.getBoundingClientRect(); return r.bottom <= 0 || r.right <= 0 || r.top >= innerHeight || r.width <= 1 || r.height <= 1; };
      const p = h.probe([
        () => !first && 'nothing on the page can take focus',
        () => first && !target && 'the first focusable element is not a link to an element on the page: ' + h.where(first),
        () => target && !target.matches('main, [role=main]') && !target.querySelector('main, [role=main]') && 'the skip link does not lead to main',
      ]);
      if (!target) return p;
      const hidden = out(first);
      first.focus({ focusVisible: true });
      await h.wait(60);
      const shown = !out(first);
      // Why it stayed hidden: a second, unlayered .sr-only (a dependency's) outranks layered focus utilities.
      const box = h.cs(first).position + ', ' + first.getBoundingClientRect().width + 'px wide';
      first.blur();
      return [...p, ...h.probe([() => !hidden && 'the skip link is in view before it is focused',
        () => !shown && 'the skip link stays out of view when focused (' + box + '; give it its own class shown on :focus, not sr-only plus focus utilities)'])];
    } },
  { tag: 'nav-switch-focus', el: 'el-app-shell', sel: '#el-app-shell .kit-shell', parts: ['kit/nav.js'],
    say: 'choosing another view (in the nav, or in the menu or dialog its button opens) marks it aria-current="page", moves focus to the view (its main or heading) and updates the page title',
    test: async (els, h) => {
      if (h.modalOpen()) return null; // a modal is open in this view: judged in the views without one
      const MAIN = 'main, [role=main], [class*=__main]';
      const onView = (a) => !!a && (a.matches(MAIN) || (!!a.closest(MAIN) && a.matches('h1, h2, h3, h4, h5, h6, [role=heading]')));
      const shut = async (v) => { if (v?.overlay) await h.close(v.overlay, v.trigger); };
      const out = [];
      if (!els.some((s) => h.viewNavs(s).length)) return { na: 'n/a: no view nav in the app (only tabs or one view): no view to switch to' };
      // One shell: switch to the next view and read what the switch did.
      const switchIn = async (s, v, next) => {
        const back = h.name(v.cur); const to = h.name(next); const title = document.title;
        // Chosen as a person does (focus, then a trusted Enter), so the app's own focus move runs.
        await h.press(next);
        const a = document.activeElement; // before the menu is opened again to read the current mark
        const after = await h.navView(s);
        out.push(...h.probe([
          () => (!after || h.name(after.cur) !== to) && 'the chosen view is not aria-current="page" after the switch',
          () => !onView(a) && 'focus is not on the new view (its main or heading) but on ' + (a && a !== document.body ? h.where(a) : 'the page'),
          // The line says "and the title updates": a contract that skipped it passed an app whose
          // title stayed the same in every view (a test audit, 24 Nov 2026).
          () => document.title === title && 'the page title stays "' + title + '" after the switch (name the view in it)',
        ]).map((x) => h.where(s) + ': ' + x));
        const ret = after && after.items.find((i) => h.name(i) === back);
        if (ret) { ret.click(); await h.wait(300); } else await shut(after);
      };
      let off = 0;
      for (const s of els) {
        const v = await h.navView(s);
        const next = v && v.items.find((i) => i !== v.cur && i.getAttribute('aria-disabled') !== 'true');
        // A view with no current item that no nav link leads to (a landing page, a 404) is judged
        // in the views the nav names.
        if (!v && h.offNav(s)) off++;
        else if (!next) { await shut(v); out.push(h.where(s) + ': no nav with a current view and another to switch to'); }
        else await switchIn(s, v, next);
      }
      return off === els.length ? { na: 'n/a: this view is not a destination in the nav (no nav link leads here): judged in the views it names' } : out;
    } },
];
