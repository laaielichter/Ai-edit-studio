/**
 * An edit inside an edit. Some shots, or a whole other project, become one clip on the timeline; opened, they are
 * a normal project again. This file holds the parts without files or processes: what goes into the nested edit,
 * what stays, and how to take it apart again. The renders and the storage are in studio.mjs.
 */
import { layout, coreClip, coreClips, clipDuration, newClipId } from '../public/edit-ops.js';
import { mapCaptions } from '../public/captions.js';
import { StudioError } from './paths.mjs';

export const MAX_NEST_DEPTH = 3;
const r3 = v => Math.round(v * 1000) / 1000;
const invalid = message => new StudioError('INVALID_ARGUMENTS', message);

/** Seconds of the timeline moved by `by`, for a layer in timeline seconds. */
const moveLayer = (e, by) => ({ ...e, at: r3((e.at ?? 0) + by), ...(e.end == null ? {} : { end: r3(e.end + by) }), ...(e.keys ? { keys: e.keys.map(([t, v]) => [r3(t + by), v]) } : {}),
  ...(e.mask?.keys ? { mask: { ...e.mask, keys: e.mask.keys.map(k => [r3(k[0] + by), ...k.slice(1)]) } } : {}) });

/** The shots that were asked for, as [first, last] positions; they must stand next to each other. */
export function shotRange(clips, refs) {
  if (!Array.isArray(refs) || !refs.length) throw invalid('clips: the shots to nest (ids or positions), next to each other.');
  const at = [...new Set(refs.map(ref => {
    const i = typeof ref === 'number' ? ref : clips.findIndex(c => c.id === ref);
    if (!Number.isInteger(i) || !clips[i]) throw invalid(`clips: there is no shot ${String(ref).slice(0, 24)}.`);
    return i;
  }))].sort((a, b) => a - b);
  if (at.at(-1) - at[0] !== at.length - 1) throw invalid('clips: the shots must stand next to each other. Move them together first ({op:"move_block"}).');
  return [at[0], at.at(-1)];
}

/**
 * Split an edit in two: the shots a..b as an edit of their own, and the edit that keeps one clip in their place.
 * The length of the timeline does not change. What belongs to the footage goes along (grades, tracks, bleeps, layers
 * on a shot); what belongs to the timeline stays (texts, music, B-roll, the look of the whole edit).
 */
export function splitForNest({ clips, options }, a, b) {
  const rows = layout(clips), group = clips.slice(a, b + 1), warnings = [];
  const locked = group.filter(c => c.locked);
  if (locked.length) throw new StudioError('SHOT_PROTECTED', `Protected shot(s): ${locked.map(c => c.label || c.id).join(', ')}. Ask the user and unlock them first, or nest the shots around them.`);
  const from = rows[a].timelineStart, to = rows[b].timelineEnd, duration = r3(to - from);
  const used = [...new Set(group.map(c => c.sourceIndex))], index = new Map(used.map((s, i) => [s, i])), ids = new Set(group.map(c => c.id));
  const own = rowsOf => (rowsOf ?? []).filter(x => index.has(x.sourceIndex)).map(x => ({ ...x, sourceIndex: index.get(x.sourceIndex) }));
  const childClips = coreClips(group).map(c => ({ ...c, sourceIndex: index.get(c.sourceIndex) }));
  delete childClips[0].transition; delete childClips[0].transitionSeconds;
  if (childClips[0].audioShift || clips[b + 1]?.audioShift) warnings.push('A sound cut (J or L) at the edge of the nested shots is now a straight cut: a nested edit has no sound outside its own length.');
  delete childClips[0].audioShift;
  // Layers with a mask that follows a tracked subject go where the footage goes.
  const tracks = own(options.tracks), names = new Set(tracks.map(k => k.id)), inside = [], outside = [];
  for (const e of options.effects ?? []) {
    if (e.clip) (ids.has(e.clip) ? inside : outside).push(e);
    else if (e.mask?.track && names.has(e.mask.track)) {
      if ((e.at ?? 0) >= from - 0.01 && (e.end ?? Infinity) <= to + 0.01) inside.push(moveLayer(e, -from));
      else { outside.push(e); warnings.push(`Effect ${e.id} follows a tracked subject inside the nested shots but also runs outside them; it no longer follows there.`); }
    } else outside.push(e);
  }
  const start = rows[a], clip = { id: newClipId(), start: 0, end: duration, speed: 1, gain: 1, label: '',
    ...(start.overlapIn > 0 ? { transition: start.transition, transitionSeconds: r3(start.overlapIn) } : {}) };
  const rest = coreClips(clips);
  // The next transition was limited by the length of its neighbour; the nested clip is longer, so the length is written down.
  if (rows[b + 1]?.overlapIn > 0) rest[b + 1].transitionSeconds = r3(rows[b + 1].overlapIn);
  if (rest[b + 1]?.audioShift) delete rest[b + 1].audioShift;
  const captions = options.autoCaptions ? [] : mapCaptions(options.captions ?? [], group, options.captionOffset ?? 0)
    .map(({ start: s, end: e, text }) => ({ start: r3(Math.max(0, s - (options.captionOffset ?? 0))), end: r3(Math.min(duration, e - (options.captionOffset ?? 0))), text })).filter(c => c.end - c.start > 0.05);
  return {
    from: r3(from), to: r3(to), duration, warnings, used,
    child: { clips: childClips, options: { masterFormat: options.masterFormat, look: 'neutral', exposure: 0, fadeIn: 0, fadeOut: 0, loudnessTarget: null, gameGain: 1, musicGain: 0.24,
      allowJumpCuts: options.allowJumpCuts, tracks, insets: (options.insets ?? []).filter(g => g.sourceIndex === undefined || index.has(g.sourceIndex)).map(g => (g.sourceIndex === undefined ? g : { ...g, sourceIndex: index.get(g.sourceIndex) })),
      bleeps: own(options.bleeps), effects: inside } },
    parent: { clip, captions,
      // `clip.sourceIndex` is filled in once the nested edit has been rendered.
      clips: [...rest.slice(0, a), clip, ...rest.slice(b + 1)], effects: outside,
      sections: (options.sections ?? []).filter((x, i, all) => !ids.has(x.clip) || all.findIndex(y => ids.has(y.clip)) === i).map(x => (ids.has(x.clip) ? { ...x, clip: clip.id } : x)) },
  };
}

/** The words of the nested edit in the seconds of its own timeline: `transcripts` are those of its sources. */
export function nestedWords(clips, transcripts) {
  const words = [];
  for (const r of layout(clips)) for (const w of transcripts[r.sourceIndex]?.words ?? []) {
    const middle = (w.start + w.end) / 2; if (middle < r.start || middle >= r.end) continue;
    const at = t => r3(r.timelineStart + (Math.min(r.end, Math.max(r.start, t)) - r.start) / (r.speed || 1));
    words.push({ ...w, start: at(w.start), end: at(w.end) });
  }
  return words.sort((x, y) => x.start - y.start);
}

/** The size a nested edit is rendered at for a frame of width × height: its shape, and never smaller than 1080p. */
export function nestSize(width, height) {
  const k = Math.max(1, 1080 / Math.min(width, height)), even = v => Math.round(v * k / 2) * 2;
  return `${even(width)}x${even(height)}`;
}

/**
 * Options that point at places in the picture of the timeline. They are measured on the widescreen frame, so with one
 * of them a nested edit is cropped along with the rest instead of rendered again for the shape of the format.
 */
export const pointsAtPicture = options => Boolean((options.regions ?? []).length || (options.effects ?? []).some(e => e.mask && e.mask.shape !== 'all'));

/**
 * Take a nested clip apart. `range` is the nested edit cut to the part the clip shows (rangeEdit); `sourceOf` gives the
 * position of each of its sources in the edit around it. Returns the clips and the options to add, in timeline seconds.
 */
export function unpackNest({ clips, options }, i, range, sourceOf) {
  const rows = layout(clips), at = rows[i], outer = clips[i], warnings = [], ids = new Map(), taken = new Set(clips.map(c => c.id));
  if ((outer.speed || 1) !== 1 || outer.volume) throw invalid('This nested clip has its own speed or volume points; set it back first ({op:"set", speed:1}), or keep it nested.');
  const inner = range.clips.map(c => {
    const id = !c.id || taken.has(c.id) ? newClipId() : c.id; taken.add(id); if (c.id) ids.set(c.id, id);
    return { ...coreClip(c), id, sourceIndex: sourceOf(c.sourceIndex), gain: Math.min(2, r3((c.gain ?? 1) * (outer.gain ?? 1))) };
  });
  if (at.overlapIn > 0) Object.assign(inner[0], { transition: outer.transition, transitionSeconds: r3(at.overlapIn) });
  const plain = { ...coreClip(outer) }; for (const k of ['id', 'sourceIndex', 'start', 'end', 'speed', 'gain', 'label', 'transition', 'transitionSeconds', 'framing', 'audioShift']) delete plain[k];
  for (const [k, v] of Object.entries(plain)) if (v === null || v === false || v === 0 || (['zoom', 'zoomEnd', 'contrast', 'saturation'].includes(k) && v === 1) || (/^focus/.test(k) && v === 0.5)) delete plain[k];
  if (Object.keys(plain).length) warnings.push(`Settings of the nested clip itself are gone: ${Object.keys(plain).join(', ')}.`);
  const o = range.options, by = at.timelineStart, shift = x => r3(x + by), total = clipDuration(outer);
  const lost = [o.music && 'music', o.narration && 'voice-over', o.title && 'title', o.endTitle && 'end title', o.logo && 'logo', o.brand && 'brand', o.lut && 'LUT', o.look && o.look !== 'neutral' && 'look', o.audioRepair && 'audio repair', o.voiceEnhance && o.voiceEnhance !== 'off' && 'voice enhance'].filter(Boolean);
  if (lost.length) warnings.push(`Not taken over, because they hold for a whole edit: ${lost.join(', ')}.`);
  const own = list => (list ?? []).map(x => ({ ...x, sourceIndex: sourceOf(x.sourceIndex) }));
  return { warnings, clips: [...coreClips(clips.slice(0, i)), ...inner, ...coreClips(clips.slice(i + 1))], add: {
    texts: (o.texts ?? []).map(t => ({ ...t, start: shift(t.start), end: shift(t.end) })),
    overlays: own(o.overlays).map(x => ({ ...x, at: shift(x.at) })),
    regions: (o.regions ?? []).map(g => ({ ...g, start: shift(g.start ?? 0), end: shift(g.end ?? total) })),
    effects: (o.effects ?? []).map(e => (e.clip ? (ids.has(e.clip) ? { ...e, clip: ids.get(e.clip) } : null) : moveLayer({ ...e, end: e.end ?? total }, by))).filter(Boolean),
    sfx: (o.sfx ?? []).map(x => ({ ...x, time: shift(x.time) })),
    captions: own(o.captions), tracks: own(o.tracks), bleeps: own(o.bleeps),
  } };
}
