// Director 0.7 editor features: clip finder, sound & motion (J/L cuts, punch-ins, speed ramps,
// freeze frames), layers (B-roll / picture-in-picture), voice & loudness, render QC, queue and recipes.
import { trackRegion, insetFromRegion } from './control.js';
import { t } from './i18n.js';
import { BLEND_MODES, formatTime, layerAt, OVERLAY_MODES, OVERLAY_POSITIONS, SPLIT_SIDES, totalDuration } from './edit-ops.js';

const $ = id => document.getElementById(id);
function el(tag, cls, text) { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; }
const option = (value, label) => Object.assign(el('option', '', label), { value });
let ctx;
const S = { clips: [], queue: null, recipes: [], run: null, runTimer: null };

async function serverCall(action, body = {}, { label, revision = true } = {}) {
  const { state } = ctx;
  if (!state.project || ctx.busy()) return null;
  if (!(await ctx.save({ quiet: true }))) return null;
  state.pending = true; state.inflight++; ctx.updateChrome();
  try {
    const data = await ctx.api(ctx.endpoint(action), 'POST', revision ? { ...body, revision: state.project.revision } : body);
    if (data.project) { ctx.acceptProject(data.project); state.dirty = false; ctx.history.reset(ctx.snapshot()); ctx.fillOptions(); ctx.renderAll(); ctx.statusView(); }
    if (label) ctx.status(label);
    return data;
  } catch (e) { if (e.code === 'REVISION_CONFLICT') ctx.conflict(); else ctx.toast(e.message); return null; }
  finally { state.pending = false; state.inflight--; ctx.updateChrome(); }
}
const selectedIds = () => ctx.state.clips.filter(c => ctx.state.selection.has(c.id)).map(c => c.id);

// ------------------------------------------------------------------ clip finder
function clipRequest(extra = {}) {
  return { count: Number($('clips-count').value) || 5, minSeconds: Number($('clips-min').value) || 15, maxSeconds: Number($('clips-max').value) || 60, platform: $('clips-platform').value, ...extra };
}
function renderClips() {
  const root = $('clips-list'); if (!root) return;
  $('clips-make').disabled = !S.clips.length || ctx.busy();
  root.replaceChildren(...S.clips.map(c => {
    const card = el('article', 'clip-card'), head = el('header');
    head.append(el('strong', '', `#${c.rank} · ${formatTime(c.start, 0)}–${formatTime(c.end, 0)} · ${Math.round(c.duration)} s`), el('span', 'score', String(c.score)));
    card.append(head, el('small', 'muted', `${t('hook')} ${c.hook} · ${t('energy')} ${c.energy}${c.speech != null ? ` · ${t('speech')} ${c.speech}` : ''}${c.complete ? ` · ${t('complete sentences')}` : ''}`));
    if (c.text) card.append(el('p', '', c.text));
    card.title = t('Click to watch this part in the source monitor');
    card.onclick = () => ctx.peekSource(c.sourceIndex, c.start);
    return card;
  }));
}
async function findClips() {
  if (!ctx.state.project?.analyzed) return ctx.toast(t('Analyse your sources first to find the strongest moments.'));
  $('clips-find').disabled = true; ctx.status(t('Finding the best clips…'));
  try { const data = await ctx.api(ctx.endpoint('find-clips'), 'POST', clipRequest()); S.clips = data.clips; renderClips(); ctx.status(t('{n} clips found ({m})', { n: data.clips.length, m: data.method })); }
  catch (e) { ctx.toast(e.message); } finally { $('clips-find').disabled = false; }
}
async function makeClips() {
  if (!confirm(t('Make {n} new projects (one per clip, vertical, with captions) and queue their renders?', { n: S.clips.length }))) return;
  $('clips-make').disabled = true;
  try {
    const data = await ctx.api(ctx.endpoint('find-clips'), 'POST', clipRequest({ create: true, render: true }));
    await ctx.refreshList();
    ctx.toast(t('{n} clip projects made; renders are in the queue.', { n: data.created.length }), data.created[0] ? [[t('Open clip 1'), () => ctx.openProject(data.created[0].projectId)]] : []);
    loadQueue();
  } catch (e) { ctx.toast(e.message); } finally { $('clips-make').disabled = false; }
}

// ------------------------------------------------------------------ layers (overlays)
function addLayer() {
  const { state } = ctx;
  const s = ctx.sources()[state.sourceIndex]; if (!s) return;
  const a = state.srcIn ?? ctx.player.time, b = state.srcOut ?? Math.min(s.duration, a + 3);
  if (b - a < 0.5) return ctx.toast(t('Choose an in/out range of at least 0.5 s (I and O).'));
  if (!state.clips.length) return ctx.toast(t('Make an edit first; layers sit above it.'));
  const pip = (s.video?.width ?? 16) / (s.video?.height ?? 9) < 1.2;
  if (ctx.edit([{ op: 'add_overlay', sourceIndex: state.sourceIndex, start: Math.round(a * 1000) / 1000, end: Math.round(b * 1000) / 1000, at: state.playhead, mode: pip ? 'pip' : 'full' }], t('Layer added'))) {
    state.srcIn = state.srcOut = null; ctx.switchTab('right', 'shot');
  }
}
let openLayer = null;
/** Strength, mixing, free place, turn and keys of a layer: the same fields as in update_overlay. */
function layerLook(o, index) {
  const box = el('details', 'brand-box layer-more'), at = Math.round((ctx.state.playhead - o.at) * 1000) / 1000, now = layerAt(o, Math.max(0, at)), inside = at >= 0 && at <= o.end - o.start, busy = ctx.busy();
  box.open = openLayer === `${o.sourceIndex}:${o.at}`; box.ontoggle = () => { if (box.open) openLayer = `${o.sourceIndex}:${o.at}`; else if (openLayer === `${o.sourceIndex}:${o.at}`) openLayer = null; };
  box.append(el('summary', '', t('Strength, mixing and movement')));
  const send = patch => ctx.edit([{ op: 'update_overlay', index, ...patch }], t('Layer'));
  // With keys a change is a key at the playhead; without, it is the setting of the whole layer.
  const place = { x: now.x ?? (/left/.test(o.position) ? 0.2 : /right/.test(o.position) ? 0.8 : 0.5), y: now.y ?? (/top/.test(o.position) ? 0.2 : /bottom/.test(o.position) ? 0.8 : 0.5), size: now.size, opacity: now.opacity };
  const keyed = patch => { const n = { ...place, ...patch }; return [...(o.keys ?? []).filter(k => Math.abs(k[0] - at) > 0.04), [Math.max(0, at), n.x, n.y, n.size, n.opacity]].sort((a, b) => a[0] - b[0]); };
  const change = patch => (o.keys ? (inside ? send({ keys: keyed(patch) }) : ctx.toast(t('Put the playhead on this layer first.'))) : send(patch));
  const range = (name, value, min, max, step, field, percent = true) => { const l = el('label', 'range-label', t(name)), out = el('output', '', percent ? `${Math.round(value * 100)}%` : `${Math.round(value)}°`), i = el('input'); Object.assign(i, { type: 'range', min, max, step, value, disabled: busy }); i.oninput = () => { out.textContent = percent ? `${Math.round(i.value * 100)}%` : `${i.value}°`; }; i.onchange = () => (field === 'rotate' ? send({ rotate: Number(i.value) }) : change(field === 'x' || field === 'y' ? { x: place.x, y: place.y, [field]: Number(i.value) } : { [field]: Number(i.value) })); l.append(' ', out, i); return l; };
  box.append(range('Strength', now.opacity, 0, 1, 0.01, 'opacity'));
  if (o.mode !== 'split') { const l = el('label', '', t('Mix with the picture')), s = el('select'); s.append(...Object.entries(BLEND_MODES).map(([k, v]) => option(k, t(v)))); s.value = o.blend ?? 'normal'; s.disabled = busy; s.onchange = () => send({ blend: s.value }); l.append(s); box.append(l); }
  if (o.mode === 'pip') {
    box.append(range('Left – right', place.x, -0.2, 1.2, 0.01, 'x'), range('Up – down', place.y, -0.2, 1.2, 0.01, 'y'), range('Size', now.size, 0.05, 1, 0.01, 'size'), range('Turn', o.rotate ?? 0, -180, 180, 1, 'rotate', false));
    const acts = el('div', 'row-actions'), add = el('button', 'secondary', t('◆ Key at playhead')); add.type = 'button'; add.disabled = !inside || busy; add.onclick = () => send({ keys: keyed({}) }); acts.append(add);
    if (o.keys) { acts.append(...o.keys.map((k, i) => { const b = el('button', 'ghost', formatTime(o.at + k[0], 1)); b.type = 'button'; b.title = t('Go to this key; double-click removes it'); b.onclick = () => ctx.seek(o.at + k[0]); b.ondblclick = () => { const keys = o.keys.filter((_, j) => j !== i); send(keys.length ? { keys } : { keys: null, x: k[1], y: k[2], size: k[3] }); }; return b; })); }
    box.append(acts);
  }
  return box;
}
function renderLayers() {
  const root = $('overlay-list'); if (!root) return;
  const rows = ctx.state.options.overlays ?? [];
  if (!rows.length) { root.replaceChildren(el('p', 'muted small', t('No layers yet.'))); return; }
  root.replaceChildren(...rows.map((o, index) => {
    const box = el('div', 'overlay-row');
    const name = ctx.sources()[o.sourceIndex]?.name ?? `#${o.sourceIndex + 1}`;
    const head = el('div', 'muted small', `${index + 1} · ${name} ${o.start.toFixed(1)}–${o.end.toFixed(1)} s → ${formatTime(o.at, 1)}`);
    head.style.cursor = 'pointer'; head.onclick = () => ctx.seek(o.at);
    const controls = el('div', 'controls');
    const mode = el('select'); mode.append(...Object.entries(OVERLAY_MODES).map(([k, v]) => option(k, t(v)))); mode.value = o.mode;
    const split = o.mode === 'split';
    const pos = el('select'); pos.append(...Object.entries(OVERLAY_POSITIONS).filter(([k]) => SPLIT_SIDES.includes(k) === split).map(([k, v]) => option(k, t(v)))); pos.value = o.position; pos.disabled = o.mode === 'full';
    const size = el('select'); size.append(...[[0.22, t('Small')], [0.32, t('Medium')], [0.45, t('Large')]].map(([v, l]) => option(String(v), l))); size.value = String([0.22, 0.32, 0.45].reduce((a, b) => (Math.abs(b - o.size) < Math.abs(a - o.size) ? b : a))); size.disabled = o.mode !== 'pip';
    const key = el('select'); key.title = t('Remove a green or blue background from this layer');
    key.append(option('', t('No green screen')), option('#00ff00', t('Green screen')), option('#0000ff', t('Blue screen')));
    if (o.key && !['#00ff00', '#0000ff'].includes(o.key)) key.append(option(o.key, `${t('Key colour')} ${o.key}`));
    key.value = o.key ?? '';
    const sound = el('select'); sound.append(option('0', t('Muted')), option('0.5', t('Low sound')), option('1', t('Full sound'))); sound.value = String(o.gain >= 1 ? 1 : o.gain > 0 ? 0.5 : 0);
    const remove = el('button', 'ghost danger', '×'); remove.type = 'button'; remove.title = t('Remove layer');
    // A split takes a half, the other modes a corner: change the place together with the mode.
    mode.onchange = () => ctx.edit([{ op: 'update_overlay', index, mode: mode.value, ...((mode.value === 'split') !== split ? { position: mode.value === 'split' ? 'right' : 'top-right' } : {}) }], t('Layer'));
    key.onchange = () => ctx.edit([{ op: 'update_overlay', index, key: key.value }], t('Layer'));
    pos.onchange = () => ctx.edit([{ op: 'update_overlay', index, position: pos.value }], t('Layer'));
    size.onchange = () => ctx.edit([{ op: 'update_overlay', index, size: Number(size.value) }], t('Layer'));
    sound.onchange = () => ctx.edit([{ op: 'update_overlay', index, gain: Number(sound.value) }], t('Layer'));
    remove.onclick = () => ctx.edit([{ op: 'remove_overlay', index }], t('Layer removed'));
    controls.append(mode, pos, size, remove); const more = el('div', 'two'); more.append(sound, key); box.append(head, controls, more, layerLook(o, index));
    return box;
  }));
}

// ------------------------------------------------------------------ hidden areas (blur, pixelate, box)
const REGION_MODES = { blur: 'Blur', pixelate: 'Pixelate', box: 'Box' };
const setRegions = (rows, label) => ctx.edit([{ op: 'set_options', options: { regions: rows } }], label);
function addRegion() {
  const { state } = ctx, rows = state.options.regions ?? [];
  if (!state.clips.length) return ctx.toast(t('Make an edit first; a hidden area belongs to the edit.'));
  if (rows.length >= 20) return ctx.toast(t('At most 20 hidden areas.'));
  const total = totalDuration(state.clips), start = Math.min(Math.round(state.playhead * 10) / 10, Math.max(0, total - 0.5));
  setRegions([...rows, { x: 0.35, y: 0.3, w: 0.3, h: 0.3, start, end: Math.min(Math.round(total * 10) / 10, start + 3), mode: 'blur', strength: 0.7, color: '#000000', label: '' }], t('Hidden area added'));
}
function renderRegions() {
  const root = $('region-list'); if (!root) return;
  const rows = ctx.state.options.regions ?? [];
  if ($('region-add')) $('region-add').disabled = ctx.busy() || !ctx.state.clips.length;
  if (!rows.length) { root.replaceChildren(el('p', 'muted small', t('Nothing is hidden.'))); return; }
  const total = Math.round(totalDuration(ctx.state.clips) * 10) / 10;
  root.replaceChildren(...rows.map((g, index) => {
    const box = el('div', 'overlay-row region-row');
    const head = el('div', 'muted small', `${index + 1} · ${t(REGION_MODES[g.mode] ?? 'Blur')} · ${formatTime(g.start ?? 0, 1)} – ${g.end == null ? t('end') : formatTime(g.end, 1)}`);
    head.style.cursor = 'pointer'; head.onclick = () => ctx.seek(g.start ?? 0);
    const change = patch => {
      const next = { ...g, ...patch };
      // Keep the area inside the frame and the end after the start, so one field never makes the whole edit invalid.
      next.w = Math.min(next.w, Math.round((1 - next.x) * 1000) / 1000); next.h = Math.min(next.h, Math.round((1 - next.y) * 1000) / 1000);
      if (next.w < 0.01 || next.h < 0.01) return ctx.toast(t('The area must stay inside the picture.'));
      if (next.end != null && next.end <= next.start) next.end = Math.round((next.start + 0.5) * 10) / 10;
      setRegions(rows.map((r, k) => (k === index ? next : r)), t('Hidden area'));
    };
    const percent = (name, field, min) => {
      const label = el('label', '', t(name)), input = el('input'); input.type = 'number'; input.min = String(min); input.max = '100'; input.step = '1'; input.value = String(Math.round(g[field] * 100));
      input.onchange = () => { const v = Number(input.value); if (!Number.isFinite(v) || v < min || v > 100) { input.value = String(Math.round(g[field] * 100)); return ctx.toast(t('Give a percentage of the picture ({a}–100).', { a: min })); } change({ [field]: v / 100 }); };
      label.append(input); return label;
    };
    const place = el('div', 'place'); place.append(percent('Left %', 'x', 0), percent('Top %', 'y', 0), percent('Width %', 'w', 1), percent('Height %', 'h', 1));
    const seconds = (name, field, fallback) => {
      const label = el('label', '', t(name)), input = el('input'); input.type = 'number'; input.min = '0'; input.max = String(total); input.step = '0.1'; input.value = String(g[field] ?? fallback);
      input.onchange = () => { const v = Number(input.value); if (!Number.isFinite(v) || v < 0 || v > total) { input.value = String(g[field] ?? fallback); return ctx.toast(t('Give a time inside the edit (0–{s} s).', { s: total })); } change({ [field]: Math.round(v * 1000) / 1000 }); };
      label.append(input); return label;
    };
    const mode = el('select'); mode.append(...Object.entries(REGION_MODES).map(([k, v]) => option(k, t(v)))); mode.value = g.mode ?? 'blur';
    mode.onchange = () => change({ mode: mode.value });
    const modeLabel = el('label', '', t('How')); modeLabel.append(mode);
    const remove = el('button', 'ghost danger', '×'); remove.type = 'button'; remove.title = t('Show this area again');
    remove.onclick = () => setRegions(rows.filter((r, k) => k !== index), t('Hidden area removed'));
    const when = el('div', 'when'); when.append(seconds('From (s)', 'start', 0), seconds('To (s)', 'end', total), modeLabel, remove);
    const follow = el('div', 'row-actions'), go = (text, use, title) => { const b = el('button', 'ghost', t(text)); b.type = 'button'; b.title = t(title); b.disabled = ctx.busy(); b.onclick = () => (use === 'inset' ? insetFromRegion(index) : trackRegion(index, use)); return b; };
    follow.append(go('◎ Follow it', g.mode ?? 'blur', 'The area moves along with what is under the outline at the playhead'), go('▣ On top in 9:16', 'inset', 'Vertical and 4:5 renders show the part under the outline again, on top of the crop'), go('◎ Keep it in the 9:16 frame', 'follow', 'The vertical crop glides along with what is under the outline; nothing is hidden'));
    box.append(head, place, when, follow);
    return box;
  }));
}

/** Drag a hidden area in the monitor to move it; drag its corner to resize it. One edit per drag. */
function wireRegionDrag() {
  const root = $('stage-regions'); if (!root) return;
  root.addEventListener('pointerdown', ev => {
    const box = ev.target.closest('i'); if (!box || ctx.busy()) return;
    const index = Number(box.dataset.index), rows = ctx.state.options.regions ?? [], g = rows[index]; if (!g) return;
    ev.preventDefault();
    const frame = root.getBoundingClientRect(), resize = ev.target.tagName === 'B', x0 = ev.clientX, y0 = ev.clientY;
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), r3 = v => Math.round(v * 1000) / 1000;
    let next = g;
    box.classList.add('dragging'); box.setPointerCapture(ev.pointerId);
    const move = e => {
      const dx = (e.clientX - x0) / frame.width, dy = (e.clientY - y0) / frame.height;
      next = resize ? { ...g, w: r3(clamp(g.w + dx, 0.02, 1 - g.x)), h: r3(clamp(g.h + dy, 0.02, 1 - g.y)) } : { ...g, x: r3(clamp(g.x + dx, 0, 1 - g.w)), y: r3(clamp(g.y + dy, 0, 1 - g.h)) };
      Object.assign(box.style, { left: `${next.x * 100}%`, top: `${next.y * 100}%`, width: `${next.w * 100}%`, height: `${next.h * 100}%` });
    };
    const up = () => {
      box.removeEventListener('pointermove', move); box.classList.remove('dragging');
      if (next !== g) setRegions(rows.map((r, k) => (k === index ? next : r)), t('Hidden area'));
    };
    box.addEventListener('pointermove', move); box.addEventListener('pointerup', up, { once: true }); box.addEventListener('pointercancel', up, { once: true });
  });
}

// ------------------------------------------------------------------ shot: sound & motion
export function renderShot() {
  if (!ctx) return;
  const clip = ctx.state.clips.find(c => ctx.state.selection.has(c.id));
  const index = clip ? ctx.state.clips.indexOf(clip) : -1;
  const v = clip?.audioShift ?? 0;
  if ($('shot-audioShift') && document.activeElement !== $('shot-audioShift')) $('shot-audioShift').value = v;
  if ($('shot-audioShift-out')) $('shot-audioShift-out').textContent = `${v > 0 ? '+' : ''}${Number(v).toFixed(1)} s${v < 0 ? ' · J' : v > 0 ? ' · L' : ''}`;
  for (const id of ['shot-audioShift']) if ($(id)) $(id).disabled = !clip || index === 0 || ctx.busy();
  for (const id of ['shot-punch', 'shot-ramp']) if ($(id)) $(id).disabled = !clip || ctx.busy();
  if ($('shot-freeze')) $('shot-freeze').disabled = !ctx.state.clips.length || ctx.busy();
  const nested = clip && ctx.sources()[clip.sourceIndex]?.nested;
  $('nest-make').disabled = !clip || ctx.busy(); $('nest-open').hidden = $('nest-apart').hidden = !nested; $('nest-apart').disabled = ctx.busy();
  $('nest-insert').disabled = !$('nest-from').value || ctx.busy();
}

// ------------------------------------------------------------------ an edit in an edit
async function nestCall(body, label) {
  const data = await serverCall('nest', body, { label });
  if (data?.warnings?.length) ctx.toast(data.warnings.join(' '));
  if (data) ctx.pollSoon();
}
async function fillNestList() {
  const { projects } = await ctx.api('/api/studio/projects'), select = $('nest-from'), old = select.value;
  select.replaceChildren(...[['', t('Choose a project…')], ...projects.filter(p => p.id !== ctx.state.project?.id && p.clipCount !== 0).map(p => [p.id, p.name])].map(([v, name]) => { const o = document.createElement('option'); o.value = v; o.textContent = name; return o; }));
  select.value = [...select.options].some(o => o.value === old) ? old : ''; $('nest-insert').disabled = !select.value || ctx.busy();
}

// ------------------------------------------------------------------ QC on export cards
export function decorateExport(card, item) {
  const acts = card.querySelector('.acts'); if (!acts) return;
  const badge = el('span', `qc-badge ${item.qc ? (item.qc.passed && item.qc.issues === 0 ? 'ok' : 'warn') : ''}`, item.qc ? `QC ${item.qc.score} · ${item.qc.loudness ?? '—'} LUFS` : '');
  if (item.qc) card.querySelector('small')?.after(badge);
  const btn = el('button', 'ghost', t('Check quality')); btn.type = 'button';
  btn.onclick = async () => {
    btn.disabled = true; ctx.status(t('Measuring loudness, black and frozen picture…'));
    try {
      const { qc } = await ctx.api(ctx.endpoint('qc'), 'POST', { exportId: item.id });
      ctx.toast(`QC ${qc.score}/100 · ${qc.loudness ?? '—'} LUFS · ${t('peak')} ${Number.isFinite(qc.truePeak) ? qc.truePeak.toFixed(1) : '—'} dB${qc.issues.length ? ` — ${qc.issues.map(i => i.message).slice(0, 2).join(' ')}` : ` — ${t('no problems found')}`}`, [], 12000);
      const { project } = await ctx.api(ctx.endpoint()); ctx.state.project.exports = project.exports; ctx.renderAll();
    } catch (e) { ctx.toast(e.message); } finally { btn.disabled = false; }
  };
  acts.append(btn);
}

// ------------------------------------------------------------------ queue + events
async function loadQueue() { try { const { queue } = await ctx.api('/api/studio/queue'); S.queue = queue; renderQueue(); } catch { /* optional */ } }
function renderQueue() {
  const root = $('queue-list'); if (!root || !S.queue) return;
  const names = new Map((ctx.state.projects ?? []).map(p => [p.id, p.name]));
  $('queue-count').textContent = S.queue.waiting.length ? t('{n} waiting', { n: S.queue.waiting.length }) : '';
  if (!S.queue.waiting.length) { root.replaceChildren(el('p', 'muted small', t('Nothing waiting. Renders that arrive while the engine is busy line up here.'))); return; }
  root.replaceChildren(...S.queue.waiting.map(j => {
    const row = el('div', 'queue-row'); row.append(el('span', '', `#${j.position} · ${j.kind === 'export' ? t('Render') : t('Auto-edit')} · ${names.get(j.projectId) ?? j.projectId.slice(0, 8)}`));
    const cancel = el('button', 'ghost', t('Cancel')); cancel.type = 'button';
    cancel.onclick = async () => { try { await ctx.api('/api/studio/queue', 'POST', { cancel: j.id }); loadQueue(); } catch (e) { ctx.toast(e.message); } };
    row.append(cancel); return row;
  }));
}
function listen() {
  if (!('EventSource' in window)) return;
  const source = new EventSource('/api/events');
  source.addEventListener('queue', e => { try { S.queue = JSON.parse(e.data).jobs; S.queue.busy = true; renderQueue(); } catch { /* ignore */ } });
  source.addEventListener('project', e => {
    try { const d = JSON.parse(e.data); if (d.id === ctx.state.project?.id && (d.revision !== ctx.state.project.revision || d.status !== ctx.state.project.status)) ctx.pollSoon(); } catch { /* ignore */ }
  });
}

// ------------------------------------------------------------------ recipes
async function loadRecipes() {
  try { const { recipes } = await ctx.api('/api/studio/recipes'); S.recipes = recipes; renderRecipes(); } catch { /* optional */ }
}
function renderRecipes() {
  const root = $('recipe-list'); if (!root) return;
  root.replaceChildren(...S.recipes.map(r => {
    const row = el('div', 'recipe-row'), text = el('div');
    text.append(el('strong', '', t(r.name)), el('small', '', t(r.description ?? '')));
    const run = el('button', 'secondary', t('Run')); run.type = 'button'; run.disabled = !ctx.state.project || ctx.busy();
    run.onclick = () => runRecipe(r);
    row.append(text, run); return row;
  }));
}
async function runRecipe(r) {
  if (!ctx.state.project) return;
  if (!(await ctx.save({ quiet: true }))) return;
  try {
    const { run } = await ctx.api('/api/studio/recipes/run', 'POST', { name: r.id, projectId: ctx.state.project.id, inputs: {} });
    S.run = { ...run, name: r.name, log: [] }; renderRun();
    clearInterval(S.runTimer);
    S.runTimer = setInterval(async () => {
      try {
        const { run: now } = await ctx.api(`/api/studio/recipes/runs/${run.id}`); S.run = now; renderRun();
        if (now.status !== 'running') { clearInterval(S.runTimer); ctx.toast(now.status === 'done' ? t('Recipe "{n}" finished.', { n: t(now.name) }) : t('Recipe stopped: {e}', { e: now.log.at(-1)?.error ?? '' })); ctx.refreshList(); }
      } catch { clearInterval(S.runTimer); }
    }, 1500);
  } catch (e) { ctx.toast(e.message); }
}
function renderRun() {
  const box = $('recipe-run'); if (!box || !S.run) return;
  box.hidden = false;
  const list = el('ol');
  for (const l of S.run.log ?? []) list.append(el('li', l.ok ? '' : 'bad', `${l.tool.replace('studio_', '')}: ${l.summary ?? l.error}`));
  box.replaceChildren(el('strong', '', `${t(S.run.name)} · ${S.run.status === 'running' ? t('step {s}/{n}', { s: S.run.step, n: S.run.steps }) : t(S.run.status)}`), list);
}

// ------------------------------------------------------------------ wiring
export function render07() {
  if (!ctx?.state.project) return;
  renderShot(); renderLayers(); renderRegions(); renderClips();
  const lt = ctx.state.options.loudnessTarget;
  if ($('loudness-target') && document.activeElement !== $('loudness-target')) $('loudness-target').value = lt == null ? 'off' : String(lt);
  if ($('insert-layer')) $('insert-layer').disabled = ctx.busy() || !ctx.state.clips.length;
  $('recipe-list')?.querySelectorAll('button').forEach(b => { b.disabled = ctx.busy(); });
}
export function onTab07(tab) { if (tab === 'deliver') loadQueue(); if (tab === 'agent') loadRecipes(); }
export function reset07() { S.clips = []; S.run = null; clearInterval(S.runTimer); if ($('recipe-run')) $('recipe-run').hidden = true; renderClips(); }

export function initDirector07(context) {
  ctx = context;
  $('clips-find').onclick = findClips;
  $('clips-make').onclick = makeClips;
  $('insert-layer').onclick = addLayer;
  if ($('region-add')) $('region-add').onclick = addRegion;
  wireRegionDrag();
  $('shot-audioShift').oninput = () => { const v = Number($('shot-audioShift').value); $('shot-audioShift-out').textContent = `${v > 0 ? '+' : ''}${v.toFixed(1)} s`; };
  $('shot-audioShift').onchange = () => ctx.edit([{ op: 'set', clips: selectedIds(), audioShift: Number($('shot-audioShift').value) }], t('Sound cut'));
  $('shot-punch').onclick = () => {
    const shots = ctx.state.clips.filter(c => ctx.state.selection.has(c.id)); if (!shots.length) return;
    const shortest = Math.min(...shots.map(c => (c.end - c.start) / (c.speed || 1)));
    const every = ctx.currentBeats().length > 4 ? { every: 2 } : { seconds: Math.max(0.8, Math.min(2, Math.floor(shortest / 2 * 10) / 10)) };
    ctx.edit([{ op: 'punch_in', clips: shots.map(c => c.id), zoom: 1.15, ...every }], t('Punch-in zooms'));
  };
  $('shot-ramp').onclick = () => { const id = selectedIds()[0]; if (id) ctx.edit([{ op: 'speed_ramp', clip: id, from: 1, to: 0.5, steps: 4 }], t('Speed ramp')); };
  $('shot-freeze').onclick = () => serverCall('freeze', { at: ctx.state.playhead, seconds: 1.5, zoomEnd: 1.12 }, { label: t('Freeze frame added') });
  $('nest-make').onclick = () => nestCall({ action: 'nest', clips: selectedIds() }, t('Nesting…'));
  $('nest-open').onclick = () => { const clip = ctx.state.clips.find(c => ctx.state.selection.has(c.id)), nested = clip && ctx.sources()[clip.sourceIndex]?.nested; if (nested) ctx.openProject(nested.projectId); };
  $('nest-apart').onclick = () => nestCall({ action: 'unnest', clip: selectedIds()[0] }, t('Nested edit taken apart'));
  $('nest-from').onfocus = () => fillNestList().catch(() => {}); $('nest-from').onchange = renderShot;
  $('nest-insert').onclick = () => nestCall({ action: 'insert', from: $('nest-from').value, at: ctx.state.playhead }, t('Nesting…'));
  fillNestList().catch(() => {});
  $('loudness-target').onchange = () => ctx.setOption('loudnessTarget', $('loudness-target').value === 'off' ? null : Number($('loudness-target').value), { commit: true });
  listen(); loadQueue();
}
