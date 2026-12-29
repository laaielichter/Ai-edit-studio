// Merge two versions of one edit that started from the same point (a project and its copy). Three-way: what only
// one side changed is taken over, what both sides changed in different ways is a conflict with a name, never a
// silent choice. Pure functions: states are { clips, options }.
import { CLIP_FIELDS, coreClips, layout, clipAt, totalDuration } from '../public/edit-ops.js';

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const r3 = n => Math.round(n * 1000) / 1000;
/** Fields that only make sense together. */
const GROUPS = { cut: ['sourceIndex', 'start', 'end', 'speed'], framing: ['framing', 'zoom', 'zoomEnd', 'focusX', 'focusY', 'focusXEnd', 'focusYEnd', 'follow', 'camera'], transition: ['transition', 'transitionSeconds'] };
const GROUPED = new Set(Object.values(GROUPS).flat());
for (const f of CLIP_FIELDS) if (f !== 'id' && !GROUPED.has(f)) GROUPS[f] = [f];
const part = (clip, group) => Object.fromEntries(GROUPS[group].map(f => [f, clip?.[f]]));
const changedParts = (from, to) => Object.keys(GROUPS).filter(g => !same(part(from, g), part(to, g)));

/** Lists that merge item by item. Those with a time on the timeline move along with the shots around them. */
const LISTS = { texts: ['start', 'end'], markers: ['time'], overlays: ['at'], sfx: ['time'], regions: ['start', 'end'], captions: null, bleeps: null, maskWords: null, tracks: null, sections: null, effects: ['at', 'end'] };
const itemKey = { tracks: x => x.id, effects: x => x.id, sections: x => x.clip };

/** A moment of one version → the same picture in the merged edit (by shot id and source second). */
export function mapTime(t, from, to) {
  if (t === null || t === undefined || !from.length || !to.length) return t;
  const total = totalDuration(from), end = totalDuration(to);
  if (t >= total - 1e-6) return r3(Math.max(0, end + (t - total)));
  const hit = clipAt(from, t), rows = layout(to);
  const same = rows.find(r => r.id === hit.clip.id && hit.sourceTime >= r.start - 0.001 && hit.sourceTime <= r.end + 0.001) ?? rows.find(r => r.sourceIndex === hit.clip.sourceIndex && hit.sourceTime >= r.start - 0.001 && hit.sourceTime <= r.end + 0.001);
  if (same) return r3(same.timelineStart + (hit.sourceTime - same.start) / (same.speed || 1));
  // The shot is gone: the start of the next one that is still there.
  for (let i = hit.index; i < from.length; i++) { const r = rows.find(x => x.id === from[i].id); if (r) return r3(i === hit.index ? Math.min(r.timelineEnd, Math.max(r.timelineStart, r.timelineStart + (hit.sourceTime - r.start) / (r.speed || 1))) : r.visibleStart); }
  return r3(end);
}

/**
 * base, mine, theirs → { clips, options, conflicts, notes, taken }. `prefer` ("mine" | "theirs") settles every conflict,
 * `resolve` settles them one by one by key.
 */
export function mergeEdits({ base, mine, theirs, prefer = null, resolve = {} }) {
  const conflicts = [], taken = { added: 0, removed: 0, changed: 0, options: [] }, notes = [];
  const settle = (key, detail) => {
    const choice = resolve[key] ?? prefer, open = !['mine', 'theirs'].includes(choice);
    conflicts.push({ key, ...detail, ...(open ? {} : { resolved: choice }) });
    return choice === 'theirs' ? 'theirs' : 'mine';
  };
  const B = new Map(coreClips(base.clips).map(c => [c.id, c])), M = new Map(coreClips(mine.clips).map(c => [c.id, c])), T = new Map(coreClips(theirs.clips).map(c => [c.id, c]));
  const name = c => c.label || c.id, result = new Map();

  for (const id of new Set([...B.keys(), ...M.keys(), ...T.keys()])) {
    const b = B.get(id), m = M.get(id), t = T.get(id);
    if (!b) { // new on one side (or, for a shot restored on both, on both)
      if (m && t && !same(m, t)) result.set(id, settle(`clip:${id}`, { what: `Shot ${name(m)} is new on both sides, with different content.` }) === 'theirs' ? t : m);
      else { result.set(id, m ?? t); if (t && !m) taken.added++; }
      continue;
    }
    if (m && t) {
      const next = { ...m };
      const theirParts = changedParts(b, t), myParts = new Set(changedParts(b, m)); let touched = false;
      for (const g of theirParts) {
        if (myParts.has(g)) {
          if (same(part(m, g), part(t, g))) continue;
          if (settle(`clip:${id}:${g}`, { what: `Shot ${name(b)}: both sides changed ${g === 'cut' ? 'its cut (footage, length or speed)' : g}.`, base: part(b, g), mine: part(m, g), theirs: part(t, g) }) !== 'theirs') continue;
        }
        for (const f of GROUPS[g]) { if (t[f] === undefined) delete next[f]; else next[f] = t[f]; }
        touched = true;
      }
      if (touched) taken.changed++;
      result.set(id, next); continue;
    }
    if (!m && !t) continue; // removed on both sides
    const left = m ?? t, edits = changedParts(b, left);
    if (!edits.length) { if (m) taken.removed++; continue; } // removed on one side, untouched on the other
    const keeper = m ? 'mine' : 'theirs';
    if (settle(`clip:${id}`, { what: `Shot ${name(b)}: removed ${m ? 'there' : 'here'}, changed ${m ? 'here' : 'there'} (${edits.join(', ')}).` }) === keeper) { result.set(id, left); if (!m) taken.added++; } else if (m) taken.removed++;
  }

  // Order: the side that moved shots decides; the other side's new shots go after the shot they followed there.
  const alive = [...result.keys()], common = alive.filter(id => B.has(id) && M.has(id) && T.has(id));
  const order = (map, ids) => [...map.keys()].filter(id => ids.includes(id)), b0 = order(B, common), m0 = order(M, common), t0 = order(T, common);
  let lead = 'mine';
  if (!same(t0, b0) && !same(t0, m0)) lead = same(m0, b0) ? 'theirs' : settle('order', { what: 'Both sides put the shots in a different order.', mine: m0, theirs: t0 });
  const [first, second] = lead === 'theirs' ? [T, M] : [M, T];
  const ids = [...first.keys()].filter(id => result.has(id)), other = [...second.keys()];
  other.forEach((id, i) => {
    if (ids.includes(id) || !result.has(id)) return;
    let at = -1; for (let k = i - 1; k >= 0 && at < 0; k--) at = ids.indexOf(other[k]);
    if (at < 0) { // before everything it knows: in front of the first shot that followed it
      let next = -1; for (let k = i + 1; k < other.length && next < 0; k++) next = ids.indexOf(other[k]);
      ids.splice(next < 0 ? ids.length : next, 0, id);
    } else ids.splice(at + 1, 0, id);
  });
  let clips = ids.map(id => result.get(id));

  // The same footage cannot be in the edit twice: both sides may have cut one shot in pieces of their own.
  for (let i = 0; i < clips.length; i++) for (let j = i + 1; j < clips.length; j++) {
    const a = clips[i], b = clips[j]; if (!a || !b || a.sourceIndex !== b.sourceIndex || Math.min(a.end, b.end) - Math.max(a.start, b.start) <= 0.001) continue;
    const mineHas = c => M.has(c.id), pair = [a, b].sort((x, y) => mineHas(y) - mineHas(x));
    const keep = settle(`overlap:${pair[0].id}:${pair[1].id}`, { what: `Shots ${name(pair[0])} and ${name(pair[1])} now show the same footage (both sides cut it differently).`, mine: { start: pair[0].start, end: pair[0].end }, theirs: { start: pair[1].start, end: pair[1].end } });
    const drop = keep === 'theirs' ? pair[0] : pair[1];
    clips[clips.indexOf(drop)] = null; if (drop === a) break;
  }
  clips = clips.filter(Boolean);
  if (clips[0]?.transition) { const { transition, transitionSeconds, ...c } = clips[0]; clips[0] = c; }

  // Settings.
  const options = { ...mine.options };
  const keys = new Set([...Object.keys(base.options), ...Object.keys(mine.options), ...Object.keys(theirs.options)]);
  for (const key of keys) {
    const b = base.options[key], m = mine.options[key], t = theirs.options[key];
    if (key in LISTS) {
      const times = LISTS[key], move = (rows, from) => (times && !same(coreClips(from), clips) ? rows.map(x => (key === 'effects' && x.clip ? x : { ...x, ...(key === 'effects' && x.keys ? { keys: x.keys.map(([t, v]) => [Math.max(0, mapTime(t, from, clips)), v]).filter((k, i, all) => !i || k[0] - all[i - 1][0] > 0.005) } : {}), ...Object.fromEntries(times.filter(f => x[f] !== undefined && x[f] !== null).map(f => [f, Math.max(0, mapTime(x[f], from, clips))])) })) : rows);
      const bl = b ?? [], ml = m ?? [], tl = t ?? [], id = itemKey[key] ?? (x => JSON.stringify(x)), has = (list, x) => list.some(y => same(x, y));
      const theirNew = tl.filter(x => !has(bl, x) && !has(ml, x)), theirGone = bl.filter(x => !has(tl, x)), myGone = bl.filter(x => !has(ml, x)), myNew = ml.filter(x => !has(bl, x));
      let rows;
      if (!theirNew.length && !theirGone.length) rows = move(ml, mine.clips);
      else {
        // An item both sides changed: the same one is gone from both, and both have something new.
        const both = theirGone.filter(x => has(myGone, x)), clash = both.length && theirNew.length && myNew.length;
        const twice = itemKey[key] ? theirNew.filter(x => myNew.some(y => id(y) === id(x))) : [];
        if ((clash && !itemKey[key]) || twice.length) {
          rows = settle(`option:${key}`, { what: `Both sides changed the same ${key}.`, mine: myNew.slice(0, 5), theirs: theirNew.slice(0, 5) }) === 'theirs' ? move(tl, theirs.clips) : move(ml, mine.clips);
        } else { rows = [...move(ml.filter(x => !has(theirGone, x)), mine.clips), ...move(theirNew, theirs.clips)]; taken.options.push(key); }
      }
      if (times) rows = rows.filter(x => x.end === undefined || x.end === null || times.length < 2 || (x.clip && key === 'effects') || x.end - (x.start ?? x.at ?? 0) > 0.1);
      // Effect layers lie on top of each other in their own order; the rest is a list in time.
      if (times && key !== 'effects') rows = rows.sort((x, y) => (x[times[0]] ?? 0) - (y[times[0]] ?? 0));
      if (rows.length || b !== undefined || m !== undefined) options[key] = rows;
      continue;
    }
    if (same(t, b) || same(t, m)) continue;
    if (!same(m, b) && settle(`option:${key}`, { what: `Both sides changed the setting ${key}.`, base: b ?? null, mine: m ?? null, theirs: t ?? null }) !== 'theirs') continue;
    if (t === undefined) delete options[key]; else options[key] = t;
    taken.options.push(key);
  }
  if (options.effects) { const known = new Set(clips.map(c => c.id)), n = options.effects.length; options.effects = options.effects.filter(e => !e.clip || known.has(e.clip)); if (options.effects.length < n) notes.push('An effect of a shot that is gone was left out.'); }
  if (options.sections) { const known = new Set(clips.map(c => c.id)), n = options.sections.length; options.sections = options.sections.filter(s => known.has(s.clip)); if (options.sections.length < n) notes.push('A chapter whose first shot is gone was left out.'); }
  return { clips, options, conflicts, open: conflicts.filter(c => !c.resolved).length, taken, notes };
}
