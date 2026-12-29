// Effects tab: effect layers with keyframes and masks, the pro colour of a shot, and volume points. Every change is
// the same operation an agent sends (add_effect, update_effect, set {grade, volume}).
import { t } from './i18n.js';
import { formatTime, layout } from './edit-ops.js';
import { EFFECTS, EFFECT_PRESETS, GRADE_SLIDERS, COLOR_FAMILIES, CURVES, WHEELS, MASK_SHAPES, amountAt, curveFunction, maskBoxAt, normalizeEffect, normalizeGrade, presetEffects, resolveEffects } from './effects.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
const button = (text, cls, onclick, title) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; if (title) b.title = title; return b; };
const option = (value, text) => { const o = el('option', '', text); o.value = value; return o; };
const pick = (rows, value, onchange, label) => { const s = el('select'); s.append(...rows.map(([v, x]) => option(v, x))); s.value = value; s.onchange = () => onchange(s.value); if (label) s.setAttribute('aria-label', label); return s; };
const r3 = v => Math.round(v * 1000) / 1000;
const PRESET_NAMES = { 'teal-orange': 'Teal and orange', 'day-for-night': 'Day for night', 'golden-hour': 'Golden hour', 'clean-pop': 'Clear and lively', 'old-film': 'Old film', dream: 'Dream', 'tilt-shift': 'Miniature', spotlight: 'Spotlight', sky: 'Bluer sky', 'skin-soft': 'Soft skin', 'color-pop': 'One colour', 'beat-punch': 'Zoom on the beat', 'beat-flash': 'Flash on the beat', 'beat-glitch': 'Glitch on the beat', 'impact-shake': 'Impact shake', 'rack-focus': 'Pull focus', 'cinema-bars': 'Cinema bars' };
const FAMILY_NAMES = { red: 'Red', orange: 'Orange (skin)', yellow: 'Yellow', green: 'Green', aqua: 'Aqua', blue: 'Blue', purple: 'Purple', magenta: 'Magenta' };
const CURVE_NAMES = { curve: 'All', red: 'Red', green: 'Green', blue: 'Blue' }, WHEEL_NAMES = { shadows: 'Shadows', mids: 'Midtones', highlights: 'Highlights' };
let ctx, open = null, scope = 'shot', moments = 'beats', drawing = null, active = false;
const ui = { curve: 'curve', family: 'orange' };

const list = () => ctx.state.options.effects ?? [];
const shot = () => ctx.state.clips.find(c => ctx.state.selection.has(c.id)) ?? null;
const shotAt = time => layout(ctx.state.clips).find(r => time < r.visibleEnd) ?? layout(ctx.state.clips).at(-1);
const change = (e, patch, label = t('Effect')) => ctx.edit([{ op: 'update_effect', id: e.id, effect: patch }], label);
/** Show a change in the monitor while a slider moves; the edit itself changes when it is let go. */
function live(e, patch) {
  let next; try { next = normalizeEffect({ ...e, ...patch, ...(patch.keys ? { amount: undefined } : {}) }); } catch { return; }
  ctx.player.options = { ...ctx.player.options, effects: list().map(x => (x.id === e.id ? next : x)) }; ctx.player.effects(ctx.player.time);
}
/** Seconds as the layer counts them (source seconds for a layer on a shot) ↔ the playhead. */
function clock(e) {
  const r = e.clip ? layout(ctx.state.clips).find(x => x.id === e.clip) : null;
  if (!r) return { of: time => time, back: s => s };
  return { of: time => r3(r.start + (time - r.timelineStart) * (r.speed || 1)), back: s => r.timelineStart + (s - r.start) / (r.speed || 1) };
}

// ------------------------------------------------------------------ slider with a number that can be typed
function slider(label, value, min, max, step, { input, commit, reset }) {
  const row = el('label', 'range-label fx-slider', t(label)), out = el('output', '', fmt(value, step)), range = el('input');
  Object.assign(range, { type: 'range', min, max, step, value });
  range.oninput = () => { out.textContent = fmt(range.value, step); input?.(Number(range.value)); };
  range.onchange = () => commit(Number(range.value));
  if (reset !== undefined) { row.title = t('Double-click to reset'); row.ondblclick = ev => { ev.preventDefault(); commit(reset); }; }
  row.append(' ', out, range); return row;
}
const fmt = (v, step) => (step >= 1 ? String(Math.round(v)) : Number(v).toFixed(2));

// ------------------------------------------------------------------ pro colour (used for a shot and for a grade layer)
function gradeEditor(value, { preview, commit }) {
  const root = el('div', 'grade'), g = value ?? {}, merge = patch => { const next = { ...g, ...patch }; for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k]; return next; };
  const send = (patch, done) => { let next; try { next = normalizeGrade(merge(patch)); } catch (e) { return done && ctx.toast(e.message); } (done ? commit : preview)(next ?? {}); };
  const sliders = names => names.map(k => { const s = GRADE_SLIDERS[k]; return slider(s.name, g[k] ?? 0, s.min, s.max, s.max > 10 ? 1 : 0.01, { input: v => send({ [k]: v }), commit: v => send({ [k]: v }, true), reset: 0 }); });
  root.append(...sliders(['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks']), ...sliders(['temperature', 'tint', 'saturation', 'vibrance', 'hue']));

  const curves = el('details', 'brand-box'); curves.open = ui.openCurves ?? false; curves.ontoggle = () => { ui.openCurves = curves.open; };
  curves.append(el('summary', '', t('Curves')));
  const channel = el('div', 'seg wide'); channel.append(...CURVES.map(c => { const b = button(t(CURVE_NAMES[c]), c === ui.curve ? 'active' : '', () => { ui.curve = c; curves.replaceWith(gradeEditor(value, { preview, commit }).querySelector('.curves-box')); }); return b; }));
  curves.classList.add('curves-box'); curves.append(channel, curveBox(g.curves?.[ui.curve], points => send({ curves: { ...g.curves, [ui.curve]: points ?? undefined } }), points => send({ curves: { ...g.curves, [ui.curve]: points ?? undefined } }, true)), el('p', 'help', t('Click to add a point and drag it. Double-click a point to remove it.')));

  const colours = el('details', 'brand-box colours-box'); colours.open = ui.openColours ?? false; colours.ontoggle = () => { ui.openColours = colours.open; };
  colours.append(el('summary', '', t('One colour at a time')));
  const fill = () => {
    const c = g.colors?.[ui.family] ?? {}, set = (k, v, done) => send({ colors: { ...g.colors, [ui.family]: { ...c, [k]: v } } }, done), row = (name, k) => slider(name, c[k] ?? 0, -1, 1, 0.01, { input: v => set(k, v), commit: v => set(k, v, true), reset: 0 });
    const chips = el('div', 'fx-chips'); chips.append(...Object.entries(COLOR_FAMILIES).map(([k, [h]]) => { const b = button('', `fx-chip${k === ui.family ? ' active' : ''}${g.colors?.[k] ? ' used' : ''}`, () => { ui.family = k; body.replaceChildren(...fill()); }, t(FAMILY_NAMES[k])); b.setAttribute('aria-label', t(FAMILY_NAMES[k])); b.style.background = `hsl(${h} 75% 52%)`; return b; }));
    return [chips, el('strong', 'small', t(FAMILY_NAMES[ui.family])), row('Hue', 'hue'), row('Saturation', 'saturation'), row('Lightness', 'light')];
  };
  const body = el('div'); body.append(...fill()); colours.append(body);

  const wheels = el('details', 'brand-box'); wheels.open = ui.openWheels ?? false; wheels.ontoggle = () => { ui.openWheels = wheels.open; };
  wheels.append(el('summary', '', t('Tint shadows, midtones and highlights')));
  const row = el('div', 'fx-wheels'); row.append(...WHEELS.map(k => {
    const box = el('label', '', t(WHEEL_NAMES[k])), c = el('input'); c.type = 'color'; c.value = g.wheels?.[k] ?? '#808080';
    c.oninput = () => send({ wheels: { ...g.wheels, [k]: c.value } }); c.onchange = () => send({ wheels: { ...g.wheels, [k]: c.value } }, true); box.append(c); return box;
  }));
  wheels.append(row, slider('Strength', g.wheels?.strength ?? 0.4, 0, 1, 0.01, { input: v => send({ wheels: { ...g.wheels, strength: v } }), commit: v => send({ wheels: { ...g.wheels, strength: v } }, true) }));
  if (g.wheels) wheels.append(button(t('Remove the tint'), 'ghost', () => send({ wheels: undefined }, true)));
  root.append(curves, colours, wheels); return root;
}
function curveBox(points, preview, commit) {
  const S = 190, c = el('canvas', 'fx-curve'); c.width = c.height = S * 2; let pts = (points ?? [[0, 0], [1, 1]]).map(p => [...p]), held = -1;
  const paint = () => {
    const g = c.getContext('2d'), Z = c.width; g.clearRect(0, 0, Z, Z); g.lineWidth = 1.5; g.strokeStyle = '#ffffff1c';
    for (const k of [0.25, 0.5, 0.75]) { g.beginPath(); g.moveTo(k * Z, 0); g.lineTo(k * Z, Z); g.moveTo(0, k * Z); g.lineTo(Z, k * Z); g.stroke(); }
    g.strokeStyle = { red: '#ff7a70', green: '#8fd6a5', blue: '#8fb0ff' }[ui.curve] ?? '#e3ef9f'; g.lineWidth = 4; g.beginPath(); const f = curveFunction(pts); for (let i = 0; i <= 80; i++) g.lineTo(i / 80 * Z, (1 - f(i / 80)) * Z); g.stroke();
    g.fillStyle = '#fff'; for (const p of pts) { g.beginPath(); g.arc(p[0] * Z, (1 - p[1]) * Z, 9, 0, 7); g.fill(); }
  };
  const at = e => { const r = c.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height))]; };
  const near = q => pts.findIndex(p => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.06), clean = () => (pts.length === 2 && pts.every(p => p[0] === p[1]) ? null : pts.map(p => p.map(r3)));
  c.onpointerdown = e => { e.preventDefault(); const q = at(e); held = near(q); if (held < 0) { if (pts.length >= 16) return; pts.push(q); pts.sort((a, b) => a[0] - b[0]); held = pts.findIndex(p => p === q); } c.setPointerCapture(e.pointerId); paint(); };
  c.onpointermove = e => { if (held < 0) return; const q = at(e), lo = held ? pts[held - 1][0] + 0.02 : 0, hi = held < pts.length - 1 ? pts[held + 1][0] - 0.02 : 1; pts[held] = [held === 0 ? 0 : held === pts.length - 1 ? 1 : Math.min(hi, Math.max(lo, q[0])), q[1]]; paint(); preview(clean()); };
  c.onpointerup = () => { if (held < 0) return; held = -1; commit(clean()); };
  c.ondblclick = e => { const i = near(at(e)); if (i > 0 && i < pts.length - 1) { pts.splice(i, 1); paint(); commit(clean()); } };
  paint(); return c;
}

// ------------------------------------------------------------------ adding
function span() {
  const { state } = ctx, total = layout(state.clips).at(-1)?.timelineEnd ?? 0;
  if (scope === 'all') return {};
  if (scope === 'here') return { at: r3(Math.min(state.playhead, Math.max(0, total - 0.5))), end: r3(Math.min(total, state.playhead + 3)) };
  const c = shot() ?? shotAt(state.playhead); return c ? { clip: c.id } : null;
}
function hits(where) {
  const { state } = ctx, rows = layout(state.clips);
  const all = moments === 'beats' ? ctx.beats() : moments === 'cuts' ? rows.slice(1).map(r => r.visibleStart) : moments === 'markers' ? (state.options.markers ?? []).map(m => m.time) : [state.playhead];
  const r = where.clip ? rows.find(x => x.id === where.clip) : null, a = r ? r.visibleStart : where.at ?? 0, b = r ? r.visibleEnd : where.end ?? rows.at(-1).timelineEnd;
  const time = clock(where); return all.filter(x => x >= a - 0.001 && x < b - 0.05).slice(0, 600).map(x => r3(time.of(x)));
}
function addPreset(name) {
  const where = ctx.state.clips.length ? span() : null; if (!where) return ctx.toast(t('Make an edit first; effects lie on the edit.'));
  const times = EFFECT_PRESETS[name].on ? hits(where) : [];
  if (EFFECT_PRESETS[name].on && !times.length) return ctx.toast(moments === 'beats' ? t('No beats here. Choose music and press “Analyse beats”, or put the hits on the cuts, markers or the playhead.') : t('Nothing to put the hits on here.'));
  let layers; try { layers = presetEffects(name, { ...where, times, span: { at: 0, end: layout(ctx.state.clips).at(-1).timelineEnd }, ...(where.clip && !times.length ? { at: ctx.state.clips.find(c => c.id === where.clip).start } : {}) }); } catch (e) { return ctx.toast(e.message); }
  // A whole-shot look keeps no start of its own, so it also covers what a later trim brings back.
  if (where.clip) layers = layers.map(e => { const { at, ...x } = e; return e.keys ? e : x; });
  open = layers[0].id; ctx.edit(layers.map(effect => ({ op: 'add_effect', effect })), t(PRESET_NAMES[name]));
}
function addType(type) {
  const where = ctx.state.clips.length ? span() : null; if (!type) return; if (!where) return ctx.toast(t('Make an edit first; effects lie on the edit.'));
  const effect = normalizeEffect({ ...where, type }); open = effect.id; ctx.edit([{ op: 'add_effect', effect }], t(EFFECTS[type].name));
}

// ------------------------------------------------------------------ one layer
function whenText(e) {
  const on = resolveEffects([{ ...e, off: false }], ctx.state.clips)[0]; const place = on ? `${formatTime(on.at, 1)}–${formatTime(on.end, 1)}` : t('not on screen');
  if (!e.clip) return place;
  const i = ctx.state.clips.findIndex(c => c.id === e.clip); return `${t('Shot')} ${i + 1} · ${place}`;
}
function layerCard(e, index) {
  const card = el('div', `overlay-row fx-row${open === e.id ? ' open' : ''}${e.off ? ' off' : ''}`), head = el('div', 'fx-head'), kind = EFFECTS[e.type], busy = ctx.busy();
  const eye = button(e.off ? '○' : '●', 'ghost', () => change(e, { off: !e.off }), t(e.off ? 'Switch on' : 'Switch off'));
  const name = button(`${t(kind.name)}${e.label && PRESET_NAMES[e.label] ? ` · ${t(PRESET_NAMES[e.label])}` : e.label ? ` · ${e.label}` : ''}`, 'fx-name', () => { open = open === e.id ? null : e.id; drawing = null; const on = resolveEffects([e], ctx.state.clips)[0]; if (open && on && (ctx.state.playhead < on.at || ctx.state.playhead >= on.end)) ctx.seek(on.keys?.length ? Math.max(on.at, on.keys.reduce((a, b) => (b[1] > a[1] ? b : a))[0]) : on.at + Math.min(0.5, (on.end - on.at) / 2)); renderEffects(); });
  name.append(el('small', 'muted', whenText(e)));
  head.append(eye, name, button('↑', 'ghost', () => ctx.edit([{ op: 'update_effect', id: e.id, effect: {}, index: index - 1 }], t('Order')), t('Closer to the picture')), button('×', 'ghost danger', () => ctx.edit([{ op: 'remove_effect', id: e.id }], t('Effect removed')), t('Remove')));
  head.children[2].disabled = index === 0; card.append(head);
  if (open !== e.id) return card;
  const time = clock(e), body = el('div', 'fx-body');
  // strength and keyframes
  const now = time.of(ctx.state.playhead), from = e.at ?? 0, strength = e.keys ? amountAt({ ...e, at: -1, end: 1e9, fadeIn: 0, fadeOut: 0 }, now) : e.amount;
  const keysWith = v => [...(e.keys ?? []).filter(k => Math.abs(k[0] - now) > 0.04), [now, v]].sort((a, b) => a[0] - b[0]);
  const amount = slider('Strength', strength, 0, 1, 0.01, { input: v => live(e, e.keys ? { keys: keysWith(v) } : { amount: v }), commit: v => change(e, e.keys ? { keys: keysWith(v) } : { amount: v }), reset: kind.amount }); amount.dataset.fx = 'amount';
  body.append(amount);
  const keys = el('div', 'fx-keys'); keys.append(button(t('◆ Key at playhead'), 'secondary', () => change(e, { keys: keysWith(strength) }, t('Key')), t('The strength moves from key to key')));
  if (e.keys) {
    if (e.keys.length <= 24) keys.append(...e.keys.map((k, i) => { const b = button(`${formatTime(time.back(k[0]), 1)} · ${Math.round(k[1] * 100)}%`, 'ghost', () => ctx.seek(time.back(k[0])), t('Go to this key; double-click removes it')); b.ondblclick = () => { const next = e.keys.filter((_, j) => j !== i); change(e, next.length ? { keys: next } : { amount: k[1] }); }; return b; }));
    else keys.append(el('span', 'muted small', t('{n} keys', { n: e.keys.length })));
    keys.append(pick([['smooth', t('Soft')], ['linear', t('Straight')], ['hold', t('Jump')]], e.ease ?? 'smooth', v => change(e, { ease: v }), t('Between keys')), button(t('No keys'), 'ghost danger', () => change(e, { amount: Math.max(...e.keys.map(k => k[1])) })));
  }
  body.append(keys);
  if (e.color) { const row = el('div', 'fx-wheels'); for (const k of ['color', 'color2']) if (e[k]) { const l = el('label', '', t(k === 'color2' ? 'Light tones' : e.color2 ? 'Dark tones' : 'Colour')), c = el('input'); c.type = 'color'; c.value = e[k]; c.oninput = () => live(e, { [k]: c.value }); c.onchange = () => change(e, { [k]: c.value }); l.append(c); row.append(l); } body.append(row); }
  if (e.type === 'grade') body.append(gradeEditor(e.settings, { preview: settings => live(e, { settings }), commit: settings => change(e, { settings }, t('Colour')) }));
  // when
  const when = el('div', 'fx-when'), field = (label, k, value, max = 7200) => { const l = el('label', '', t(label)), i = el('input'); Object.assign(i, { type: 'number', min: 0, max, step: 0.1, value }); i.onchange = () => change(e, { [k]: i.value === '' ? null : k.startsWith('fade') ? Number(i.value) : r3(time.of(Number(i.value))) }); l.append(i); return l; };
  const on = resolveEffects([{ ...e, off: false }], ctx.state.clips)[0];
  when.append(field('From (s)', 'at', r3(on?.at ?? time.back(from))), field('To (s)', 'end', r3(on?.end ?? 0)), field('Fade in', 'fadeIn', e.fadeIn ?? 0, 30), field('Fade out', 'fadeOut', e.fadeOut ?? 0, 30)); body.append(when);
  if (!kind.frame) body.append(maskEditor(e));
  for (const n of body.querySelectorAll('input,select,button')) n.disabled = busy;
  card.append(body); return card;
}
function maskEditor(e) {
  const m = e.mask, box = el('details', 'brand-box'); box.open = Boolean(m) || ui.openMask === e.id; box.ontoggle = () => { ui.openMask = box.open ? e.id : null; };
  box.append(el('summary', '', t('Only on a part of the picture (mask)')));
  const tracks = ctx.state.options.tracks ?? [], set = patch => change(e, { mask: patch && { ...m, ...patch } }, t('Mask'));
  const value = !m ? '' : m.track ? `track:${m.track}` : m.shape;
  const make = v => {
    drawing = null; if (!v) return change(e, { mask: null }, t('Mask'));
    const keep = m ? { feather: m.feather, ...(m.invert ? { invert: true } : {}), ...(m.color ? { color: m.color, range: m.range } : {}), ...(m.luma ? { luma: m.luma } : {}) } : {};
    if (v.startsWith('track:')) return change(e, { mask: { ...keep, track: v.slice(6) } }, t('Mask'));
    const place = m && m.x !== undefined ? { x: m.x, y: m.y, w: m.w, h: m.h } : {};
    change(e, { mask: { ...keep, shape: v, ...(v === 'polygon' ? { points: m?.points ?? [[0.35, 0.3], [0.65, 0.3], [0.7, 0.7], [0.3, 0.7]] } : v === 'all' ? (m?.color || m?.luma ? {} : { color: '#d02020' }) : v === 'linear' ? { x: 0, y: 0, w: 1, h: 0.6 } : place) } }, t('Mask'));
  };
  const names = { ellipse: 'Ellipse', rect: 'Rectangle', linear: 'Gradient from the top', polygon: 'Drawn shape', all: 'Only a colour' };
  box.append(pick([['', t('Whole picture')], ...Object.keys(MASK_SHAPES).map(k => [k, t(names[k])]), ...tracks.map(k => [`track:${k.id}`, `${t('Follows')} ${k.label || t('Subject')}`])], value, make, t('Mask')));
  if (!m) return box;
  if (m.shape === 'polygon') box.append(button(drawing === e.id ? t('Done drawing') : t('Draw a new shape'), drawing === e.id ? 'primary' : 'ghost', () => { if (drawing === e.id) { finishDrawing(e); } else { drawing = e.id; ui.points = []; renderEffects(); } }));
  if (m.shape !== 'all') box.append(slider('Soft edge', m.feather ?? 0.3, 0, 1, 0.01, { input: v => live(e, { mask: { ...m, feather: v } }), commit: v => set({ feather: v }) }), el('p', 'help', m.track ? t('The mask moves along with the subject.') : t('Drag the outline in the 16:9 monitor to place it, and its corner to resize it.')));
  if (['ellipse', 'rect'].includes(m.shape) && !m.track) {
    const time = clock(e), now = () => time.of(ctx.state.playhead), keys = el('div', 'fx-keys'); // the panel is not drawn again when the playhead moves
    keys.append(button(t('◆ Place at playhead'), 'secondary', () => change(e, { mask: maskKeyed(m, now(), maskBoxAt(m, now(), e.ease), true) }, t('Mask')), t('The mask moves from point to point. Go to another moment and drag the outline.')));
    if (m.keys) {
      if (m.keys.length <= 24) keys.append(...m.keys.map((k, i) => { const b = button(formatTime(time.back(k[0]), 1), 'ghost', () => ctx.seek(time.back(k[0])), t('Go to this point; double-click removes it')); b.ondblclick = () => { const next = m.keys.filter((_, j) => j !== i); change(e, { mask: next.length ? { ...m, keys: next } : still(m, k) }, t('Mask')); }; return b; }));
      else keys.append(el('span', 'muted small', t('{n} keys', { n: m.keys.length })));
      if (!e.keys) keys.append(pick([['smooth', t('Soft')], ['linear', t('Straight')], ['hold', t('Jump')]], e.ease ?? 'smooth', v => change(e, { ease: v }), t('Between points')));
      keys.append(button(t('Stand still'), 'ghost danger', () => { const b = maskBoxAt(m, now(), e.ease); change(e, { mask: still(m, [0, b.x, b.y, b.w, b.h]) }, t('Mask')); }));
    }
    box.append(keys);
  }
  if (m.track) box.append(slider('Size', m.w ?? 1.4, 0.5, 6, 0.05, { input: v => live(e, { mask: { ...m, w: v, h: v } }), commit: v => set({ w: v, h: v }) }));
  const inv = el('label', 'toggle'), check = el('input'); check.type = 'checkbox'; check.checked = Boolean(m.invert); check.onchange = () => set({ invert: check.checked }); inv.append(check, ` ${t('Everywhere except here')}`); box.append(inv);
  const col = el('label', 'toggle'), cc = el('input'); cc.type = 'checkbox'; cc.checked = Boolean(m.color); cc.onchange = () => { const { color, range, ...x } = m; change(e, { mask: cc.checked ? { ...m, color: '#d02020' } : x.shape === 'all' && !x.luma ? null : x }, t('Mask')); }; col.append(cc, ` ${t('Only this colour')}`);
  if (m.color) { const c = el('input'); c.type = 'color'; c.value = m.color; c.oninput = () => live(e, { mask: { ...m, color: c.value } }); c.onchange = () => set({ color: c.value }); col.append(' ', c); if (window.EyeDropper) col.append(button(t('Pick'), 'ghost', async ev => { ev.preventDefault(); try { set({ color: (await new window.EyeDropper().open()).sRGBHex }); } catch { /* cancelled */ } })); }
  box.append(col); if (m.color) box.append(slider('Reach', m.range ?? 0.15, 0.01, 0.6, 0.01, { input: v => live(e, { mask: { ...m, range: v } }), commit: v => set({ range: v }) }));
  return box;
}

// ------------------------------------------------------------------ the mask in the monitor
/** The mask with its box at second `now`: a new or changed point when it moves (or `start`), otherwise its one place. */
function maskKeyed(m, now, b, start = false) {
  if (!m.keys && !start) return { ...m, ...b };
  return { ...m, keys: [...(m.keys ?? []).filter(k => Math.abs(k[0] - now) > 0.04), [now, r3(b.x), r3(b.y), r3(b.w), r3(b.h)]].sort((a, b) => a[0] - b[0]) };
}
const still = (m, k) => { const { keys, ...rest } = m; return { ...rest, x: k[1], y: k[2], w: k[3], h: k[4] }; };
let dragging = false;
function renderMask() {
  const root = $('stage-mask'); if (!root) return;
  const e = active && ctx.state.aspect === '16:9' && ctx.state.mode === 'program' ? list().find(x => x.id === open) : null, m = e?.mask, box = m?.keys ? maskBoxAt(m, clock(e).of(ctx.state.playhead), e.ease) : m;
  root.classList.toggle('drawing', Boolean(drawing)); root.replaceChildren();
  if (!m || m.track || m.shape === 'all') return;
  if (m.shape === 'polygon') {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), poly = document.createElementNS(NS, drawing ? 'polyline' : 'polygon'), pts = drawing ? ui.points : m.points;
    svg.setAttribute('viewBox', '0 0 100 100'); svg.setAttribute('preserveAspectRatio', 'none'); poly.setAttribute('points', pts.map(p => `${p[0] * 100},${p[1] * 100}`).join(' ')); svg.append(poly); root.append(svg);
    pts.forEach((p, i) => { const b = el('b'); b.style.left = `${p[0] * 100}%`; b.style.top = `${p[1] * 100}%`; b.dataset.point = i; root.append(b); });
  } else {
    const i = el('i', m.shape); Object.assign(i.style, { left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }); i.append(el('b')); root.append(i);
  }
}
function finishDrawing(e) { const points = ui.points ?? []; drawing = null; if (points.length >= 3) change(e, { mask: { ...e.mask, points } }, t('Mask')); else renderEffects(); }
function wireMask() {
  const root = $('stage-mask'); if (!root) return;
  root.addEventListener('pointerdown', ev => {
    const e = list().find(x => x.id === open), m = e?.mask; if (!m || ctx.busy()) return;
    const frame = root.getBoundingClientRect(), at = q => [r3(Math.min(1, Math.max(0, (q.clientX - frame.left) / frame.width))), r3(Math.min(1, Math.max(0, (q.clientY - frame.top) / frame.height)))];
    ev.preventDefault();
    if (drawing) { if (ui.points.length >= 3 && Math.hypot(...at(ev).map((v, i) => v - ui.points[0][i])) < 0.03) return finishDrawing(e); if (ui.points.length < 40) ui.points.push(at(ev)); return renderMask(); }
    const point = ev.target.dataset?.point, resize = ev.target.tagName === 'B', x0 = ev.clientX, y0 = ev.clientY; if (ev.target === root) return;
    let next = m; root.setPointerCapture(ev.pointerId); dragging = true;
    const now = clock(e).of(ctx.state.playhead), was = m.keys ? maskBoxAt(m, now, e.ease) : m; let box = was;
    const move = q => {
      const dx = (q.clientX - x0) / frame.width, dy = (q.clientY - y0) / frame.height, lim = (v, a, b) => r3(Math.min(b, Math.max(a, v)));
      if (point !== undefined) next = { ...m, points: m.points.map((p, i) => (i === Number(point) ? at(q) : p)) };
      else if (m.shape === 'polygon') next = { ...m, points: m.points.map(p => [lim(p[0] + dx, 0, 1), lim(p[1] + dy, 0, 1)]) };
      else { box = resize ? { x: was.x, y: was.y, w: lim(was.w + dx, 0.03, 2), h: lim(was.h + dy, 0.03, 2) } : { x: lim(was.x + dx, -1, 1), y: lim(was.y + dy, -1, 1), w: was.w, h: was.h }; next = maskKeyed(m, now, box); }
      live(e, { mask: next });
      if (next.points) { root.querySelector('polygon')?.setAttribute('points', next.points.map(p => `${p[0] * 100},${p[1] * 100}`).join(' ')); root.querySelectorAll('b').forEach((b, i) => { b.style.left = `${next.points[i][0] * 100}%`; b.style.top = `${next.points[i][1] * 100}%`; }); }
      else { const i = root.querySelector('i'); if (i) Object.assign(i.style, { left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }); }
    };
    const up = () => { dragging = false; root.removeEventListener('pointermove', move); if (next !== m) change(e, { mask: next }, t('Mask')); };
    root.addEventListener('pointermove', move); root.addEventListener('pointerup', up, { once: true }); root.addEventListener('pointercancel', up, { once: true });
  });
}

// ------------------------------------------------------------------ the shot: pro colour and volume points
function renderShotGrade() {
  const root = $('shot-grade'); if (!root) return; const c = shot(); root.hidden = !c; if (!c || root.contains(document.activeElement) && document.activeElement.type === 'range' && root.dataset.clip === `${c.id}:${JSON.stringify(c.grade ?? null)}`) return;
  const key = `${c.id}:${JSON.stringify(c.grade ?? null)}`; if (root.dataset.clip === key && root.childElementCount) return; root.dataset.clip = key;
  const ids = () => ctx.state.clips.filter(x => ctx.state.selection.has(x.id)).map(x => x.id);
  const preview = grade => { const row = ctx.player.rows.find(r => r.id === c.id); if (row) { row.grade = grade; ctx.player.effects(ctx.player.time); } };
  const commit = grade => ctx.edit([{ op: 'set', clips: ids(), grade: Object.keys(grade).length ? grade : null }], t('Colour'));
  const acts = el('div', 'row-actions'); acts.append(button(t('Copy to all shots'), 'ghost', () => ctx.edit([{ op: 'set', clip: 'all', grade: c.grade ?? null }], t('Colour to all shots'))), button(t('Reset'), 'ghost', () => commit({})), button(t('Save as LUT'), 'ghost', () => saveCube(c), t('A .cube file for other editors and camera monitors')));
  root.replaceChildren(gradeEditor(c.grade, { preview, commit }), acts);
}
async function saveCube(c) {
  if (!c.grade) return ctx.toast(t('Change the colour of this shot first.'));
  try { const r = await ctx.api(ctx.endpoint('effects'), 'POST', { action: 'cube', effect: { settings: c.grade } }); ctx.toast(t('Saved: {file}', { file: r.file }), [], 12000); } catch (e) { ctx.toast(e.message); }
}
function renderVolume() {
  const root = $('volume-points'); if (!root) return; const c = shot(), r = c && layout(ctx.state.clips).find(x => x.id === c.id); root.replaceChildren(); if (!c) return;
  const points = c.volume ?? [], at = r3(r.start + (ctx.state.playhead - r.timelineStart) * (r.speed || 1)), inside = at >= c.start && at <= c.end, set = rows => ctx.edit([{ op: 'set', clip: c.id, volume: rows }], t('Volume'));
  const put = v => set([...points.filter(p => Math.abs(p[0] - at) > 0.04), [at, v]].sort((a, b) => a[0] - b[0]));
  const acts = el('div', 'row-actions'); for (const [v, label] of [[0, 'Silent here'], [0.5, 'Half here'], [1, 'Full here']]) { const b = button(t(label), 'ghost', () => put(v), t('Puts a volume point at the playhead')); b.disabled = !inside || ctx.busy(); acts.append(b); }
  root.append(acts, ...points.map((p, i) => { const row = el('div', 'overlay-row fx-point'), go = button(formatTime(r.timelineStart + (p[0] - r.start) / (r.speed || 1), 1), 'ghost', () => ctx.seek(r.timelineStart + (p[0] - r.start) / (r.speed || 1))), range = el('input'); Object.assign(range, { type: 'range', min: 0, max: 2, step: 0.05, value: p[1] }); range.setAttribute('aria-label', t('Volume')); const out = el('output', 'small', `${Math.round(p[1] * 100)}%`); range.oninput = () => { out.textContent = `${Math.round(range.value * 100)}%`; }; range.onchange = () => set(points.map((q, j) => (j === i ? [q[0], Number(range.value)] : q))); row.append(go, range, out, button('×', 'ghost danger', () => set(points.filter((_, j) => j !== i)), t('Remove'))); return row; }));
  if (!points.length) root.append(el('p', 'help', t('Put the playhead in the shot: the volume moves in a straight line from point to point.')));
}

// ------------------------------------------------------------------ the tab
export function renderEffects() {
  renderShotGrade(); renderVolume(); renderMask(); if (!$('fx-list')) return;
  const rows = list(), c = shot(); $('fx-count').textContent = rows.length || '';
  $('fx-scope').options[0].textContent = c ? `${t('This shot')} (${ctx.state.clips.indexOf(c) + 1})` : t('The shot at the playhead');
  $('fx-list').replaceChildren(...(rows.length ? rows.map(layerCard) : [el('p', 'muted small', t('No effects yet. Choose a look above.'))]));
  for (const b of document.querySelectorAll('#fx-presets button')) b.disabled = ctx.busy() || !ctx.state.clips.length;
  $('fx-exact').disabled = ctx.busy() || !ctx.state.clips.length;
}
/** While the playhead moves: the strength slider of a layer with keys shows the value at that moment. */
export function followEffects(time) {
  if (!active || !open) return; const e = list().find(x => x.id === open); if (e?.mask?.keys && !dragging) renderMask(); if (!e?.keys) return;
  const range = document.querySelector('[data-fx=amount] input'); if (!range || document.activeElement === range && !ctx.player.playing) return;
  range.value = amountAt({ ...e, at: -1, end: 1e9, fadeIn: 0, fadeOut: 0 }, clock(e).of(time)); range.previousElementSibling.textContent = fmt(range.value, 0.01);
}
async function exactFrame() {
  if (!(await ctx.save({ quiet: true }))) return; const b = $('fx-exact'); b.disabled = true; ctx.status(t('Making the exact picture…'));
  try {
    const preview = { '16:9': 'landscape', '9:16': 'vertical', '1:1': 'square', '4:5': 'portrait' }[ctx.state.aspect] ?? 'landscape';
    const { frame } = await ctx.api(ctx.endpoint('frame'), 'POST', { at: ctx.state.playhead, previewFormat: preview, size: 'large' });
    const img = $('fx-shot'); img.src = `data:image/jpeg;base64,${frame.imageBase64}`; img.hidden = false; ctx.status(t('This is the picture as the render makes it. Move the playhead to go on.'));
  } catch (e) { ctx.toast(e.message); } finally { b.disabled = false; }
}
export function hideExact() { const img = $('fx-shot'); if (img && !img.hidden) img.hidden = true; }
export function openEffect(id) { open = id; ctx.switchTab('right', 'effects'); }
export function onTabEffects(tab) { active = tab === 'effects'; if (!active) drawing = null; renderEffects(); }
export function resetEffects() { open = null; drawing = null; hideExact(); }
export function initEffects(context) {
  ctx = context; if (!$('fx-list')) return;
  $('fx-scope').onchange = () => { scope = $('fx-scope').value; }; $('fx-on').onchange = () => { moments = $('fx-on').value; };
  $('fx-presets').append(...Object.keys(EFFECT_PRESETS).map(k => button(t(PRESET_NAMES[k]), 'fx-preset', () => addPreset(k), t(EFFECT_PRESETS[k].about))));
  $('fx-type').append(...Object.entries(EFFECTS).map(([k, e]) => option(k, t(e.name)))); $('fx-type').onchange = () => { addType($('fx-type').value); $('fx-type').value = ''; };
  const by = $('fx-bypass'), hold = on => { ctx.player.bypass = on; ctx.player.effects(ctx.player.time); };
  by.onpointerdown = () => hold(true); for (const k of ['onpointerup', 'onpointerleave', 'onpointercancel']) by[k] = () => hold(false);
  $('fx-exact').onclick = exactFrame; wireMask();
}
