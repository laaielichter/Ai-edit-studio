// studio_watch: what an editor sees and hears in the FINISHED render that the plan cannot show.
//  - where burned-in text and captions really land (the same drawtext / libass lines, drawn on a blank frame),
//    whether the picture behind them leaves them readable, and whether an app's own buttons cover them;
//  - dead air in the final mix and a sound that is cut off at the end;
//  - cuts that fall inside a spoken word and an ending in the middle of a sentence (from the transcript).
// Every issue carries a time and, where one exists, a fix made of ordinary studio_edit operations, so the
// finish loop in studio.mjs can apply them, render again and measure again. Measured signals, not taste.
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { endWithJob, jobStopped, killProcess } from './process.mjs';
import { StudioError } from './paths.mjs';
import { JPEG } from './matrix.mjs';
import { findFfmpegTools } from './ffmpeg.mjs';
import { captionDrawStyle, textDrawStyle, fixedDrawStyle, captionWrapMax, textWrapMax, wrapLines, filterPath, filterColors } from './render.mjs';
import { buildAss } from './captions-ass.mjs';
import { layout, TEXT_POSITIONS } from '../public/edit-ops.js';

const r2 = n => Math.round(n * 100) / 100, r3 = n => Math.round(n * 1000) / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * The part of a 9:16 frame an app covers with its own interface, as fractions of the frame.
 * TikTok and Reels: the pixel margins creator guides agree on for 1080×1920 (TikTok 108 top, 320 bottom,
 * 60 left, 120 right; Reels 220 top, 420 bottom, 35 at the sides). Shorts and Stories have no figure the
 * guides agree on, so they use the centred 900×1400 box that is cited as safe on every app. These are
 * guidance figures for organic posts, not limits a platform enforces, and apps move their buttons.
 */
export const SAFE_ZONES = Object.freeze({
  tiktok: { top: 108 / 1920, bottom: 320 / 1920, left: 60 / 1080, right: 120 / 1080, source: 'TikTok margins 108/320/60/120 px on 1080×1920' },
  reels: { top: 220 / 1920, bottom: 420 / 1920, left: 35 / 1080, right: 35 / 1080, source: 'Reels margins 220/420 px, 1010 px wide, on 1080×1920' },
  shorts: { top: 260 / 1920, bottom: 260 / 1920, left: 90 / 1080, right: 90 / 1080, source: 'centred 900×1400 box (universal safe area)' },
  story: { top: 260 / 1920, bottom: 260 / 1920, left: 90 / 1080, right: 90 / 1080, source: 'centred 900×1400 box (universal safe area)' },
});
/** The zones of a platform for this frame, or null when the frame is not 9:16 (the figures are for full-screen vertical video). */
export function safeZone(platform, width, height) {
  const zone = SAFE_ZONES[platform];
  if (!zone || !width || !height || Math.abs(width / height - 9 / 16) / (9 / 16) > 0.03) return null;
  return zone;
}
/** Which edges of the app interface a box (fractions of the frame) runs into. */
export function zoneHits(box, zone, tolerance = 0.006) {
  if (!zone || !box) return [];
  const hits = [];
  if (box.y < zone.top - tolerance) hits.push('top');
  if (box.y + box.h > 1 - zone.bottom + tolerance) hits.push('bottom');
  if (box.x < zone.left - tolerance) hits.push('left');
  if (box.x + box.w > 1 - zone.right + tolerance) hits.push('right');
  return hits;
}
const overlaps = (a, b) => a && b && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// ---------------------------------------------------------------- speech

const SENTENCE_END = /[.!?…。！？]["'”’)\]]*$/u;
/**
 * Cuts inside a spoken word, and an ending in the middle of a sentence.
 * rows = layout(clips); transcripts = { [sourceIndex]: { words:[{start,end,text}] } } in SOURCE seconds.
 */
export function speechCuts({ clips, transcripts = {}, sources = [], maxIssues = 24, margin = 0.05, pad = 0.08 }) {
  const rows = layout(clips), issues = [];
  const wordsOf = index => transcripts[index]?.words ?? transcripts[String(index)]?.words ?? [];
  const inside = (words, t) => words.find(w => t > w.start + margin && t < w.end - margin);
  const say = w => String(w.text).replace(/[^\p{L}\p{N}'’-]+/gu, '').slice(0, 24) || '…';
  const last = rows.at(-1);
  let ending = null;
  if (last && (last.gain ?? 1) > 0) {
    const words = wordsOf(last.sourceIndex);
    if (words.some(w => SENTENCE_END.test(w.text))) {
      // the last word that is (at least partly) heard before the cut
      const final = words.filter(w => w.end > last.start + margin && w.start < last.end - margin).at(-1);
      // Only when speech runs up to the cut: an ending on a pause after an unpunctuated word is not cut off.
      if (final && !SENTENCE_END.test(final.text) && last.end - final.end < 0.6) {
        const k = words.indexOf(final);
        const stopAt = words.findIndex((w, j) => j > k && SENTENCE_END.test(w.text));
        const stop = stopAt >= 0 ? words[stopAt] : null, after = stop ? words[stopAt + 1] : null;
        const room = sources[last.sourceIndex]?.duration ?? Infinity;
        // end a little after the sentence, but before the next word starts
        const to = stop ? r3(Math.min(room, after ? Math.max(stop.end + 0.02, Math.min(after.start - 0.06, stop.end + 0.2)) : stop.end + 0.2)) : null;
        ending = { severity: 'warning', code: 'ENDS_MID_SENTENCE', time: r2(last.timelineEnd), clip: last.index,
          message: `The video ends in the middle of a sentence (after "${say(final)}")${stop ? `; the sentence ends ${r2(Math.max(0, stop.end - last.end))} s later` : ''}.`,
          ...(stop && stop.end - last.end <= 4 && to > last.end + 0.02 && to >= stop.end - 0.001 ? { fix: { label: 'Let the sentence finish', operations: [{ op: 'trim', clip: last.id ?? last.index, end: to }] } } : {}) };
      }
    }
  }
  rows.forEach((r, i) => {
    if ((r.gain ?? 1) <= 0 || issues.length >= maxIssues) return;
    const words = wordsOf(r.sourceIndex);
    if (!words.length) return;
    const prev = rows[i - 1], next = rows[i + 1];
    const joined = (a, b) => a && b && a.sourceIndex === b.sourceIndex && Math.abs(b.start - a.end) < 0.03 && (a.speed ?? 1) === (b.speed ?? 1);
    if (!joined(prev, r)) {
      const w = inside(words, r.start);
      if (w) {
        const before = words[words.indexOf(w) - 1];
        const floor = prev && prev.sourceIndex === r.sourceIndex && prev.end <= r.start ? prev.end : 0;
        const to = r3(Math.max(floor, before ? Math.min(w.start - 0.02, Math.max(before.end + 0.02, w.start - pad)) : w.start - pad, 0));
        issues.push({ severity: 'warning', code: 'CUT_MID_WORD', time: r2(r.timelineStart), clip: r.index, message: `Shot ${i + 1} starts inside the word "${say(w)}" (${r2(r.start - w.start)} s into it).`,
          ...(to < r.start - 0.01 ? { fix: { label: 'Start before the word', operations: [{ op: 'trim', clip: r.id ?? r.index, start: to }] } } : {}) });
      }
    }
    if (!joined(r, next) && !(r === last && ending?.fix)) {
      const w = inside(words, r.end);
      if (w) {
        const after = words[words.indexOf(w) + 1];
        const room = sources[r.sourceIndex]?.duration ?? Infinity;
        const ceiling = next && next.sourceIndex === r.sourceIndex && next.start >= r.end ? next.start : room;
        const to = r3(Math.min(ceiling, room, after ? Math.max(w.end + 0.02, Math.min(after.start - 0.02, w.end + pad)) : w.end + pad));
        issues.push({ severity: 'warning', code: 'CUT_MID_WORD', time: r2(r.timelineEnd), clip: r.index, message: `Shot ${i + 1} ends inside the word "${say(w)}" (${r2(w.end - r.end)} s before it is finished).`,
          ...(to > r.end + 0.01 ? { fix: { label: 'End after the word', operations: [{ op: 'trim', clip: r.id ?? r.index, end: to }] } } : {}) });
      }
    }
  });
  if (ending) issues.push(ending);
  return issues;
}

// ---------------------------------------------------------------- sound

const RATE = 16000, WINDOW = 320; // 20 ms windows
const AUDIBLE = -60; // dBFS: a window above this has something to hear
/** Level of the finished mix in 20 ms windows (dBFS, mono). Streamed: a 20-minute render stays a few hundred kB. */
export function audioEnvelope(file, { tools = findFfmpegTools(), maxSeconds = 1500 } = {}) {
  return new Promise((resolve, reject) => {
    const child = endWithJob(spawn(tools.ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe', '-i', file, '-t', String(maxSeconds), '-vn', '-ac', '1', '-ar', String(RATE), '-f', 's16le', 'pipe:1'], { windowsHide: true }));
    const db = []; let rest = Buffer.alloc(0), sum = 0, n = 0, err = '';
    const timer = setTimeout(() => { killProcess(child); reject(new StudioError('WATCH_TIMEOUT', 'Listening to the render took too long.')); }, 10 * 60_000);
    child.stdout.on('data', chunk => {
      const data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      const even = data.length - (data.length % 2);
      for (let o = 0; o < even; o += 2) {
        const v = data.readInt16LE(o) / 32768; sum += v * v;
        if (++n === WINDOW) { db.push(sum > 0 ? Math.max(-120, 10 * Math.log10(sum / WINDOW)) : -120); sum = 0; n = 0; }
      }
      rest = data.subarray(even);
    });
    child.stderr.on('data', c => { err = (err + c).slice(-1500); });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', () => {
      clearTimeout(timer);
      if (child.stoppedByJob) return reject(jobStopped());
      resolve({ window: WINDOW / RATE, db: Float32Array.from(db), duration: db.length * WINDOW / RATE, error: db.length ? null : err.trim() || 'no sound' }); });
  });
}

/**
 * Dead air and an abrupt end in a level envelope. "Quiet" is below −45 dBFS or 30 dB under the programme's
 * own level, whichever is lower, for at least `min` seconds; the fades at both ends are left alone.
 */
export function listen(envelope, { duration, fadeIn = 0, fadeOut = 0, min = 1.5, keep = 0.2 } = {}) {
  const { db, window } = envelope, total = duration ?? envelope.duration;
  if (!db?.length) return { hasSound: false, programLevel: null, deadAir: [], abruptEnd: null, silentShare: 1 };
  const sorted = Float32Array.from(db).sort();
  // The programme level is judged from the windows that sound at all: a render with 4 s of speech and 16 s of
  // silence has sound (and dead air), even though most of its windows are silent.
  const audible = sorted.filter(v => v > AUDIBLE);
  const hasSound = audible.length * window >= 0.5; // at least half a second of real sound
  const program = hasSound ? audible[Math.floor(audible.length * 0.7)] : sorted[Math.floor(sorted.length * 0.7)]; // the level the programme sits at when something sounds
  const threshold = Math.min(-45, program - 30);
  const quietWindows = db.reduce((count, v) => count + (v < threshold ? 1 : 0), 0);
  const silentShare = quietWindows / db.length;
  const ranges = [];
  if (hasSound) {
    let start = null;
    for (let i = 0; i <= db.length; i++) {
      const quiet = i < db.length && db[i] < threshold;
      if (quiet && start === null) start = i;
      if (!quiet && start !== null) {
        const a = start * window, b = Math.min(total, i * window); start = null;
        if (b - a < min) continue;
        if (b <= Math.max(0.3, fadeIn) + 0.05) continue; // inside the fade-in
        if (b >= total - 0.1 && b - a < Math.max(0.3, fadeOut) + min) continue; // the tail of the fade-out
        ranges.push({ start: r2(a), end: r2(b), seconds: r2(b - a), cut: { from: r2(a < 0.05 ? 0 : a + keep), to: r2(b - keep) } });
      }
    }
  }
  // Sound that holds its level through every window of the last tenth of a second runs into the end of the file:
  // no pause, no fade. (The decoder may drop the last few hundredths, so "the last frame" cannot be claimed.)
  const tail = db.subarray(Math.max(0, db.length - 5));
  const tailLevel = tail.length ? Math.min(...tail) : -120;
  const abruptEnd = hasSound && fadeOut < 0.05 && tailLevel > Math.max(-32, program - 12) ? { level: r2(tailLevel) } : null;
  return { hasSound, programLevel: r2(program), threshold: r2(threshold), deadAir: ranges, abruptEnd, silentShare: r3(silentShare) };
}

/**
 * anchoredAfter(t): something is pinned to the timeline after t (a text, marker, effect, layer, a voice-over), so a
 * cut before it would move the picture under it. It may return a string that says what is pinned.
 */
export function soundIssues(heard, { duration, anchoredAfter = () => false }) {
  const issues = [];
  if (!heard.hasSound) return [{ severity: 'tip', code: 'NO_SOUND', time: 0, message: 'The render has no audible sound.' }];
  if (heard.silentShare > 0.8) return [{ severity: 'tip', code: 'MOSTLY_SILENT', time: 0, message: `${Math.round(heard.silentShare * 100)} % of the render is silent.` }];
  for (const d of heard.deadAir.slice(0, 20)) {
    const atEnd = d.end >= duration - 0.1;
    const fixable = !atEnd && d.cut.to - d.cut.from >= 0.4;
    const pinned = fixable && anchoredAfter(d.cut.from);
    const why = typeof pinned === 'string' ? pinned : 'texts, markers, effects and layers after it keep their times: move them too';
    issues.push({ severity: d.seconds >= 3 ? 'warning' : 'tip', code: 'DEAD_AIR', time: d.start, message: `Dead air ${d.start.toFixed(1)}–${d.end.toFixed(1)} s: ${d.seconds.toFixed(1)} s with nothing to hear (below ${heard.threshold} dBFS)${atEnd ? ', at the end of the video' : ''}.`,
      measured: { start: d.start, end: d.end }, ...(fixable ? { fix: { label: `Cut ${r2(d.cut.to - d.cut.from)} s of silence${pinned ? ` (${why})` : ''}`, ...(pinned ? { creative: true } : {}),
        operations: [{ op: 'delete_range', from: d.cut.from, to: d.cut.to }] } } : {}) });
  }
  if (heard.abruptEnd) issues.push({ severity: 'tip', code: 'ABRUPT_END', time: r2(duration), message: `The sound runs at ${heard.abruptEnd.level} dBFS until the very end: no pause and no fade in the last tenth of a second.`,
    fix: { label: 'Fade out over 0.4 s', creative: true, operations: [{ op: 'set_options', options: { fadeOut: 0.4 } }] } });
  return issues;
}

/**
 * What a cut at timeline time t would move out of place: anchoredAfter for soundIssues. A voice-over is laid on the
 * timeline from narrationStart and runs (padded) to the end of the edit, so ANY cut slides the picture against it
 * and shortens it; texts, markers, effects, layers, hidden areas and bleeps keep their times.
 */
export function anchorsOf(options = {}) {
  const times = [...(options.texts ?? []).map(t => t.start), ...(options.markers ?? []).map(m => m.time), ...(options.sfx ?? []).map(x => x.time), ...(options.overlays ?? []).map(o => o.at),
    ...(options.regions ?? []).map(r => r.start ?? 0), ...(options.bleeps ?? []).map(b => b.start ?? 0)].filter(Number.isFinite);
  const narration = Boolean(options.narration);
  return t => (narration ? 'the voice-over keeps its timeline times: the picture after the cut would slide against it' : times.some(x => x > t));
}

/**
 * A dead-air cut (timeline seconds, measured on the clips in `rows` = layout(clips)) as remove_ranges in SOURCE
 * seconds, so it stays right when another fix of the same pass moves the timeline. remove_ranges cuts every clip of
 * a source: when another shot of the edit plays the same source range (a reused shot, a cold open, a still), that
 * shot would lose footage too, so the cut is `shared` and must not be applied without asking.
 */
export function deadAirCut(rows, { from, to }) {
  const bySource = new Map(), measured = new Set();
  for (const [k, r] of rows.entries()) {
    const a = Math.max(from, r.timelineStart), b = Math.min(to, r.timelineEnd);
    if (b - a < 0.05) continue;
    measured.add(k);
    const s = r.speed || 1, range = { start: r3(r.start + (a - r.timelineStart) * s), end: r3(r.start + (b - r.timelineStart) * s) };
    bySource.set(r.sourceIndex, [...(bySource.get(r.sourceIndex) ?? []), range]);
  }
  const shared = rows.some((r, k) => !measured.has(k) && (bySource.get(r.sourceIndex) ?? []).some(x => x.start < r.end && x.end > r.start));
  return { operations: [...bySource].map(([sourceIndex, ranges]) => ({ op: 'remove_ranges', sourceIndex, ranges })), shared };
}

/** Timeline fields of the operations a picture fix can carry (trim start/end are SOURCE seconds and never move). */
const TIMELINE_FIELDS = { update_text: ['start', 'end'], add_text: ['start', 'end'], delete_range: ['from', 'to'], add_marker: ['time'] };
/**
 * An issue measured in a render that starts with `offset` seconds of brand intro, back in timeline seconds: its
 * time and the time fields of its fix.
 */
export function toTimeline(issue, offset = 0) {
  if (!offset) return issue;
  const back = v => Math.max(0, r3(v - offset));
  const out = { ...issue, ...(Number.isFinite(issue.time) ? { time: Math.max(0, r2(issue.time - offset)) } : {}) };
  if (Array.isArray(issue.fix?.operations)) {
    out.fix = { ...issue.fix, operations: issue.fix.operations.map(o => {
      const fields = (TIMELINE_FIELDS[o?.op] ?? []).filter(k => Number.isFinite(o[k]));
      return fields.length ? { ...o, ...Object.fromEntries(fields.map(k => [k, back(o[k])])) } : o;
    }) };
  }
  return out;
}

/**
 * Where the moment at timeline time t of one version of the edit (fromRows = layout(clips)) is in another version
 * (toRows): the same source frame, found through the clips. null when the other version does not play it.
 */
export function mapTime(t, fromRows, toRows) {
  const eps = 1e-6;
  const row = fromRows.find(r => t >= r.timelineStart - eps && t <= r.timelineEnd + eps);
  if (!row) return null;
  const second = row.start + (t - row.timelineStart) * (row.speed || 1);
  const at = toRows.filter(r => r.sourceIndex === row.sourceIndex && second >= r.start - eps && second <= r.end + eps)
    .map(r => r.timelineStart + (second - r.start) / (r.speed || 1));
  if (!at.length) return null;
  return r3(at.reduce((best, x) => (Math.abs(x - t) < Math.abs(best - t) ? x : best)));
}

// ---------------------------------------------------------------- picture

/** ffmpeg → raw bytes (argv only). */
function capture(tools, args, { maxBytes, timeoutMs = 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    const child = endWithJob(spawn(tools.ffmpeg, args, { windowsHide: true }));
    const chunks = []; let size = 0, err = '';
    const timer = setTimeout(() => { killProcess(child); reject(new StudioError('WATCH_TIMEOUT', 'Reading a frame took too long.')); }, timeoutMs);
    child.stdout.on('data', c => { chunks.push(c); size += c.length; if (size > maxBytes) killProcess(child); });
    child.stderr.on('data', c => { err = (err + c).slice(-1500); });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', () => {
      clearTimeout(timer);
      if (child.stoppedByJob) return reject(jobStopped());
      resolve({ data: Buffer.concat(chunks), err: err.trim() }); });
  });
}
/** Size of the measuring frame: the render's shape, 480 px on the long side (even numbers). */
export function measureSize(width, height) {
  const k = 480 / Math.max(width, height), even = v => Math.max(2, Math.round(v * k / 2) * 2);
  return { w: even(width), h: even(height) };
}
/** One frame of a video as RGB at the measuring size. */
export async function frameRgb(file, time, { w, h }, tools = findFfmpegTools(), view = '') {
  const { data, err } = await capture(tools, ['-hide_banner', '-nostdin', '-v', 'error', '-ss', Math.max(0, time).toFixed(3), '-protocol_whitelist', 'file,pipe', '-threads', '1', '-i', file, '-an', '-frames:v', '1',
    '-vf', `${view}scale=${w}:${h}:flags=area,format=rgb24`, '-f', 'rawvideo', 'pipe:1'], { maxBytes: w * h * 3 + 16 });
  if (data.length < w * h * 3) throw new StudioError('WATCH_FRAME', `No frame at ${time.toFixed(2)} s. ${err}`.trim());
  return data.subarray(0, w * h * 3);
}

const KEY = [0, 255, 0]; // the blank frame the text is drawn on; anything that differs is ink
const hexRgb = hex => { const n = parseInt(String(hex).replace(/^0x|#/, ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** Text styles whose own box sits behind the letters: readable on any picture. */
const BOXED_TEXT = new Set(['lower', 'callout', 'note']);

/**
 * Draw one text or caption exactly as the render does (same style string, same line breaks, same font) on a
 * blank frame, and return where its ink is. item: {kind:'text', text, style, position},
 * {kind:'caption', text, style, position, animation, upper} or {kind:'fixed', field:'title'|'label'|'endTitle', text}.
 */
export async function inkOf(item, { w, h, renderW = w, renderH = h, vertical, colors = {}, fontFile = null, fontName, fontsDir = null, dir, tools = findFfmpegTools() }) {
  await fs.mkdir(dir, { recursive: true });
  const stamp = `${process.pid}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const textFile = path.join(dir, `ink-${stamp}.txt`), assFile = path.join(dir, `ink-${stamp}.ass`);
  const font = fontFile ? `fontfile='${filterPath(fontFile)}':` : '';
  // Drawn at the render's own size, then scaled down like the render's frames: the styles have minimum font sizes and
  // borders in pixels, so drawing at the small measuring size would give letters and boxes that are too big.
  const input = ['-hide_banner', '-nostdin', '-v', 'error', '-f', 'lavfi', '-i', `color=c=0x00FF00:s=${renderW}x${renderH}:r=10:d=2`];
  let filter, seek = [];
  try {
    if (item.kind === 'caption' && item.animation && item.animation !== 'none') {
      // libass: the whole cue at once (karaoke, highlight) or its first chunk (pop, words), half a second in.
      await fs.writeFile(assFile, buildAss([{ start: 0, end: 2, text: item.text }], { width: renderW, height: renderH, animation: item.animation, style: item.style, position: item.position, colors, fontName, upper: item.upper }), 'utf8');
      filter = `ass=filename='${filterPath(assFile)}'${fontsDir ? `:fontsdir='${filterPath(fontsDir)}'` : ''}`;
      seek = ['-ss', '0.5'];
    } else if (item.kind === 'fixed') {
      await fs.writeFile(textFile, item.text, 'utf8');
      filter = `drawtext=${font}textfile='${filterPath(textFile)}':expansion=none:${fixedDrawStyle(item.field, item.text, renderW, colors)}`;
    } else if (item.kind === 'caption') {
      await fs.writeFile(textFile, wrapLines(item.text, captionWrapMax(item.style, vertical)).join('\n'), 'utf8');
      filter = `drawtext=${font}textfile='${filterPath(textFile)}':expansion=none:${captionDrawStyle(item.style, item.position, renderW, vertical, colors)}:x=(w-text_w)/2`;
    } else {
      await fs.writeFile(textFile, wrapLines(item.text, textWrapMax(item.style, vertical)).join('\n'), 'utf8');
      filter = `drawtext=${font}textfile='${filterPath(textFile)}':expansion=none:${textDrawStyle(item.style, item.position, renderW, vertical, colors)}`;
    }
    const { data, err } = await capture(tools, [...input, ...seek, '-frames:v', '1', '-vf', `${filter}${renderW !== w || renderH !== h ? `,scale=${w}:${h}:flags=area` : ''},format=rgb24`, '-f', 'rawvideo', 'pipe:1'], { maxBytes: w * h * 3 + 16 });
    if (data.length < w * h * 3) throw new StudioError('WATCH_FRAME', `The text could not be drawn for measuring. ${err}`.trim());
    return inkMask(data.subarray(0, w * h * 3), w, h);
  } finally { await fs.rm(textFile, { force: true }).catch(() => {}); await fs.rm(assFile, { force: true }).catch(() => {}); }
}
/** Ink = every pixel that is not the blank frame. Returns the mask, its box (fractions) and whether it touches the frame edge. */
export function inkMask(rgb, w, h) {
  const mask = new Uint8Array(w * h);
  let x0 = w, y0 = h, x1 = -1, y1 = -1, count = 0;
  for (let i = 0, p = 0; i < w * h; i++, p += 3) {
    if (Math.abs(rgb[p] - KEY[0]) + Math.abs(rgb[p + 1] - KEY[1]) + Math.abs(rgb[p + 2] - KEY[2]) > 48) {
      mask[i] = 1; count++;
      const x = i % w, y = (i - x) / w;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  if (!count) return { mask, count: 0, box: null, px: null, clipped: [] };
  const clipped = [x0 <= 0 && 'left', x1 >= w - 1 && 'right', y0 <= 0 && 'top', y1 >= h - 1 && 'bottom'].filter(Boolean);
  return { mask, count, px: { x0, y0, x1, y1 }, box: { x: r3(x0 / w), y: r3(y0 / h), w: r3((x1 - x0 + 1) / w), h: r3((y1 - y0 + 1) / h) }, clipped };
}
const linear = v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
export const contrastRatio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/**
 * Contrast (WCAG ratio) between a text colour and the picture around its letters: the pixels of the render
 * frame inside the text's box (a little wider) that are not ink. The quarter of the picture closest to the
 * text colour decides: text has to be readable on the worst part behind it, not on the average.
 */
export function contrastBehind(frame, ink, w, h, textColor) {
  if (!ink.px) return null;
  const padX = Math.round((ink.px.x1 - ink.px.x0) * 0.04) + 2, padY = Math.round((ink.px.y1 - ink.px.y0) * 0.15) + 2;
  const xa = Math.max(0, ink.px.x0 - padX), xb = Math.min(w - 1, ink.px.x1 + padX), ya = Math.max(0, ink.px.y0 - padY), yb = Math.min(h - 1, ink.px.y1 + padY);
  const values = [];
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const i = y * w + x;
    if (ink.mask[i]) continue;
    values.push(luminance([frame[i * 3], frame[i * 3 + 1], frame[i * 3 + 2]]));
  }
  if (values.length < 12) return null;
  values.sort((a, b) => a - b);
  const text = luminance(textColor);
  const at = q => values[Math.min(values.length - 1, Math.floor(values.length * q))];
  const behind = text >= 0.5 ? at(0.75) : at(0.25);
  return { ratio: r2(contrastRatio(text, behind)), behind: r3(behind), text: r3(text) };
}
/** Contrast of a text colour on the picture inside a box (fractions): used to try another position in the same frame. */
export function contrastInBox(frame, box, w, h, textColor) {
  const xa = clamp(Math.floor(box.x * w), 0, w - 1), xb = clamp(Math.ceil((box.x + box.w) * w), 0, w - 1), ya = clamp(Math.floor(box.y * h), 0, h - 1), yb = clamp(Math.ceil((box.y + box.h) * h), 0, h - 1);
  const values = [];
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) values.push(luminance([frame[(y * w + x) * 3], frame[(y * w + x) * 3 + 1], frame[(y * w + x) * 3 + 2]]));
  if (!values.length) return null;
  values.sort((a, b) => a - b);
  const text = luminance(textColor), behind = values[Math.min(values.length - 1, Math.floor(values.length * (text >= 0.5 ? 0.75 : 0.25)))];
  return r2(contrastRatio(text, behind));
}

/** Evenly spread sample of at most n items (keeps the first and the last). */
export function spread(items, n) {
  if (items.length <= n) return items.map((item, index) => ({ item, index }));
  return Array.from({ length: n }, (_, k) => { const index = Math.round(k * (items.length - 1) / (n - 1)); return { item: items[index], index }; });
}

/** Run a task for every item, a few at a time, results in order: drawing and reading frames is one FFmpeg call each. */
export async function pooled(items, task, workers = Math.max(2, Math.min(6, Math.floor(os.availableParallelism() / 2)))) {
  const out = new Array(items.length); let next = 0;
  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, async () => { while (next < items.length) { const i = next++; out[i] = await task(items[i], i); } }));
  return out;
}

/** Minimum contrast for letters that only have an outline or a shadow behind them. */
export const MIN_CONTRAST = 1.8;
const READ_CHARS_PER_SECOND = 20;

/**
 * Watch the picture of a finished render: every on-screen text, the fixed opening title, end title and label, and the
 * captions (all of them up to maxCues, above that an even sample). `measured` says how many were looked at.
 * texts = normalised options.texts (TIMELINE s); cues = mapCaptions(...) (TIMELINE s).
 */
export async function watchPicture({ file, width, height, vertical, duration, texts = [], fixed = {}, start = 0, cues = [], captionStyle = 'box', captionPosition = 'low', captionAnimation = 'none', captionCase = 'normal',
  colors = {}, fontFile = null, fontName = 'DejaVu Sans', fontsDir = null, platform = null, dir, tools = findFfmpegTools(), maxTexts = 100, maxCues = 60, hasAss = true, view = '' }) {
  const size = measureSize(width, height), { w, h } = size;
  const zone = safeZone(platform, width, height);
  const c = filterColors(colors), textRgb = hexRgb(c.text);
  const draw = { w, h, renderW: width, renderH: height, vertical, colors, fontFile, fontName, fontsDir, dir, tools };
  const issues = [], measured = { frames: 0, texts: { total: 0, measured: 0 }, fixed: { total: 0, measured: 0 }, captions: { total: cues.length, measured: 0 } };
  const frames = new Map();
  const frameAt = t => { const key = t.toFixed(2); if (!frames.has(key)) { frames.set(key, frameRgb(file, t, size, tools, view)); measured.frames++; } return frames.get(key); };
  const zoneText = hits => `the ${hits.join(' and ')} of the frame, where ${platform} puts its own ${hits.includes('right') ? 'buttons' : hits.includes('bottom') ? 'caption and buttons' : 'interface'}`;

  // --- captions first: where they sit decides where a text may go
  const animated = captionAnimation && captionAnimation !== 'none' && hasAss;
  const captionItem = (text, position = captionPosition, style = captionStyle) => ({ kind: 'caption', text, style, position, animation: animated ? captionAnimation : 'none', upper: captionCase === 'upper' });
  let captionBand = null;
  const captionBoxed = !animated ? captionStyle === 'box' : captionStyle === 'box' && !['pop', 'words'].includes(captionAnimation);
  if (cues.length) {
    const longest = cues.reduce((a, b) => (b.text.length > a.text.length ? b : a));
    const sample = spread(cues.filter(q => q.end - q.start >= 0.3 && q.start < duration - 0.1), maxCues);
    let worst = null, hitsAny = null, clippedAny = null;
    const band = await inkOf(captionItem(longest.text), draw);
    captionBand = band.box;
    if (band.clipped.length) clippedAny = band.clipped;
    if (band.box) { const hits = zoneHits(band.box, zone); if (hits.length) hitsAny = { hits, time: longest.start }; }
    const looked = await pooled(sample, async ({ item: cue }) => {
      const ink = await inkOf(captionItem(cue.text), draw);
      if (!ink.box) return null;
      const t = clamp((cue.start + cue.end) / 2, 0, Math.max(0, duration - 0.05));
      return { cue, ink, t, contrast: captionBoxed ? null : contrastBehind(await frameAt(t), ink, w, h, textRgb) };
    });
    let hard = 0;
    for (const seen of looked) {
      if (!seen) continue;
      measured.captions.measured++;
      if (!hitsAny) { const hits = zoneHits(seen.ink.box, zone); if (hits.length) hitsAny = { hits, time: seen.cue.start }; }
      if (!clippedAny && seen.ink.clipped.length) clippedAny = seen.ink.clipped;
      if (seen.contrast && seen.contrast.ratio < MIN_CONTRAST) hard++;
      if (seen.contrast && (!worst || seen.contrast.ratio < worst.ratio)) worst = { ...seen.contrast, time: r2(seen.t), text: seen.cue.text.slice(0, 40) };
    }
    if (hitsAny) {
      let fix;
      for (const position of ['low', 'middle', 'high'].filter(p => p !== captionPosition)) {
        const other = await inkOf(captionItem(longest.text, position), draw);
        if (other.box && !zoneHits(other.box, zone).length && !other.clipped.length) { fix = { label: `Captions to "${position}"`, operations: [{ op: 'set_options', options: { captionPosition: position } }] }; break; }
      }
      issues.push({ severity: 'warning', code: 'CAPTIONS_IN_UI_ZONE', time: r2(hitsAny.time), message: `Captions reach into ${zoneText(hitsAny.hits)}.`, measured: { box: band.box }, ...(fix ? { fix } : {}) });
    }
    if (clippedAny) issues.push({ severity: 'warning', code: 'CAPTIONS_OUT_OF_FRAME', time: r2(longest.start), message: `The longest caption line runs to the ${clippedAny.join(' and ')} edge of the picture: letters are cut off.`, measured: { box: band.box } });
    if (worst && worst.ratio < MIN_CONTRAST) {
      issues.push({ severity: 'warning', code: 'CAPTIONS_LOW_CONTRAST', time: worst.time, message: `Captions are hard to read at ${worst.time} s ("${worst.text}"): the picture behind them is almost the colour of the letters (contrast ${worst.ratio}:1, aim for 3:1 or more).${hard > 1 ? ` ${hard} of ${measured.captions.measured} measured captions have this.` : ''}`,
        measured: { contrast: worst.ratio, ...(hard > 1 ? { captions: hard } : {}) }, ...(!animated || !['pop', 'words'].includes(captionAnimation) ? { fix: { label: 'Captions on a box', operations: [{ op: 'set_options', options: { captionStyle: 'box' } }] } } : {}) });
    }
  }

  // --- the fixed texts: opening title (first 3 s), end title (last 3 s) and the label in the corner
  const FIXED = { title: 'The opening title', endTitle: 'The end title', label: 'The label' }, total = duration - start, fixedInk = [];
  for (const field of Object.keys(FIXED)) {
    const text = String(fixed[field] ?? '').replace(/[\r\n\t\0]/g, ' ').trim().slice(0, field === 'label' ? 70 : 100); if (!text) continue;
    measured.fixed.total++;
    const from = field === 'endTitle' ? start + Math.max(3, total - 3) : start, to = field === 'title' ? start + Math.min(3, total) : duration;
    if (to - from < 0.1) { issues.push({ severity: 'warning', code: 'TEXT_NOT_SHOWN', time: r2(duration), field, message: `${FIXED[field]} "${text.slice(0, 40)}" is never on screen: it starts at 3 s and the edit is shorter.` }); measured.fixed.measured++; continue; }
    const ink = await inkOf({ kind: 'fixed', field, text }, draw); if (!ink.box) continue;
    measured.fixed.measured++; fixedInk.push({ field, box: ink.box, from, to });
    const problems = [], hits = zoneHits(ink.box, zone), name = `${FIXED[field]} "${text.slice(0, 40)}"`;
    if (hits.length) problems.push({ code: 'TEXT_IN_UI_ZONE', message: `${name} reaches into ${zoneText(hits)}.` });
    if (ink.clipped.length) problems.push({ code: 'TEXT_OUT_OF_FRAME', message: `${name} runs to the ${ink.clipped.join(' and ')} edge of the picture: letters are cut off.` });
    if (captionBand && overlaps(ink.box, captionBand) && cues.some(q => q.start < to && q.end > from)) problems.push({ code: 'TEXT_OVER_CAPTIONS', message: `${name} and the captions are drawn on top of each other.` });
    let low = null;
    if (field === 'title') { // the only one without its own box
      for (const k of [0.2, 0.5, 0.8]) { const at = clamp(from + (to - from) * k, 0, Math.max(0, duration - 0.05)), q = contrastBehind(await frameAt(at), ink, w, h, [255, 255, 255]); if (q && (!low || q.ratio < low.ratio)) low = { ...q, time: r2(at) }; }
      if (low && low.ratio < MIN_CONTRAST) problems.push({ code: 'TEXT_LOW_CONTRAST', message: `${name} is hard to read at ${low.time} s: the picture behind it is almost the colour of the letters (contrast ${low.ratio}:1, aim for 3:1 or more).` });
    }
    const need = Math.max(1, text.length / READ_CHARS_PER_SECOND + 0.3);
    if (field !== 'label' && to - from < need - 0.15) issues.push({ severity: 'tip', code: 'TEXT_TOO_BRIEF', time: r2(from), field, message: `${name} is on screen for ${r2(to - from)} s; ${text.length} characters need about ${r2(need)} s to read.` });
    if (!problems.length) continue;
    // Its place is fixed, so the way out is an ordinary text with the same words at a place that works.
    let fix = null;
    for (const cand of (field === 'label' ? [['note', 'left-low'], ['note', 'left-high'], ['note', 'high']] : [['title', 'center'], ['title', 'high'], ['lower', 'center'], ['lower', 'high'], ['lower', 'low']])) {
      const other = await inkOf({ kind: 'text', text, style: cand[0], position: cand[1] }, draw);
      if (!other.box || other.clipped.length || zoneHits(other.box, zone).length || (captionBand && cues.length && overlaps(other.box, captionBand))) continue;
      let busy = false; for (const o of texts) if (o.start < to && o.end > from && overlaps(other.box, (await inkOf({ kind: 'text', text: o.text, style: o.style, position: o.position }, draw)).box ?? {})) { busy = true; break; }
      if (busy) continue;
      if (!BOXED_TEXT.has(cand[0]) && (contrastInBox(await frameAt(clamp((from + to) / 2, 0, Math.max(0, duration - 0.05))), other.box, w, h, textRgb) ?? 99) < 3) continue;
      fix = { label: `Replace it by a text at "${cand[1]}"`, creative: true, operations: [{ op: 'set_options', options: { [field]: '' } }, { op: 'add_text', start: r3(from), end: r3(to), text, style: cand[0], position: cand[1] }] }; break;
    }
    problems.forEach((p, k) => issues.push({ severity: 'warning', code: p.code, time: r2(p.code === 'TEXT_LOW_CONTRAST' ? low.time : from), field, message: p.message,
      measured: { box: ink.box, ...(p.code === 'TEXT_LOW_CONTRAST' ? { contrast: low.ratio } : {}) }, ...(fix && k === 0 ? { fix } : fix ? { fixedBy: problems[0].code } : {}) }));
  }

  // --- on-screen texts
  const shown = texts.map((t, index) => ({ ...t, index })).filter(t => t.start < duration - 0.05);
  measured.texts.total = shown.length;
  // Where each text will be once this watch's fixes are applied: its own place, or where an earlier fix moves it.
  // A text is never moved onto another text that is on screen at the same time (nor two texts to one free spot).
  const places = new Map();
  const placeOf = async o => { if (!places.has(o.index)) places.set(o.index, (await inkOf({ kind: 'text', text: o.text, style: o.style, position: o.position }, draw)).box); return places.get(o.index); };
  for (const { item: t } of spread(shown, maxTexts)) {
    const end = Math.min(t.end, duration), label = `Text ${t.index + 1} "${t.text.slice(0, 40)}"`;
    const ink = await inkOf({ kind: 'text', text: t.text, style: t.style, position: t.position }, draw);
    if (!places.has(t.index)) places.set(t.index, ink.box);
    if (!ink.box) continue;
    measured.texts.measured++;
    const problems = [];
    const hits = zoneHits(ink.box, zone);
    if (hits.length) problems.push({ code: 'TEXT_IN_UI_ZONE', message: `${label} reaches into ${zoneText(hits)}.` });
    if (ink.clipped.length) problems.push({ code: 'TEXT_OUT_OF_FRAME', message: `${label} runs to the ${ink.clipped.join(' and ')} edge of the picture: letters are cut off.` });
    const underCaption = captionBand && overlaps(ink.box, captionBand) && cues.some(q => q.start < end && q.end > t.start);
    if (underCaption) problems.push({ code: 'TEXT_OVER_CAPTIONS', message: `${label} and the captions are drawn on top of each other.` });
    const onFixed = fixedInk.find(f => f.from < end && f.to > t.start && overlaps(ink.box, f.box));
    if (onFixed) problems.push({ code: 'TEXT_OVER_TEXT', message: `${label} and ${FIXED[onFixed.field].toLowerCase()} are drawn on top of each other.` });
    let low = null;
    const times = end - t.start > 2 ? [0.2, 0.5, 0.8] : [0.5];
    const sampleFrames = [];
    for (const k of times) { const at = clamp(t.start + (end - t.start) * k, 0, Math.max(0, duration - 0.05)); sampleFrames.push({ at, frame: await frameAt(at) }); }
    if (!BOXED_TEXT.has(t.style)) {
      for (const s of sampleFrames) { const q = contrastBehind(s.frame, ink, w, h, textRgb); if (q && (!low || q.ratio < low.ratio)) low = { ...q, time: r2(s.at) }; }
      if (low && low.ratio < MIN_CONTRAST) problems.push({ code: 'TEXT_LOW_CONTRAST', message: `${label} is hard to read at ${low.time} s: the picture behind it is almost the colour of the letters (contrast ${low.ratio}:1, aim for 3:1 or more).` });
      else low = null;
    }
    if (problems.length) {
      // Look for a place where the same words work, in the same frames: free of the app interface, inside the picture, clear of the
      // captions and of other texts, readable. First another position in the same style, then the engine's own lower-third box.
      let fix = null;
      const busyCaptions = cues.some(q => q.start < end && q.end > t.start);
      const candidates = [...Object.keys(TEXT_POSITIONS).filter(p => p !== t.position).map(position => ({ position, style: t.style })),
        ...(t.style === 'lower' ? [] : [t.position, ...Object.keys(TEXT_POSITIONS).filter(p => p !== t.position)].map(position => ({ position, style: 'lower' })))];
      for (const cand of candidates) {
        const other = await inkOf({ kind: 'text', text: t.text, style: cand.style, position: cand.position }, draw);
        if (!other.box || other.clipped.length || zoneHits(other.box, zone).length) continue;
        if (captionBand && busyCaptions && overlaps(other.box, captionBand)) continue;
        let onText = false;
        for (const o of shown) if (o.index !== t.index && o.start < end && o.end > t.start && overlaps(other.box, await placeOf(o))) { onText = true; break; }
        if (onText || fixedInk.some(f => f.from < end && f.to > t.start && overlaps(other.box, f.box))) continue;
        if (!BOXED_TEXT.has(cand.style) && sampleFrames.some(s => (contrastInBox(s.frame, other.box, w, h, textRgb) ?? 99) < 3)) continue;
        const moved = cand.position !== t.position, boxed = cand.style !== t.style;
        fix = { label: `${moved ? `Move to "${cand.position}"` : 'Lower-third box behind the text'}${moved && boxed ? ' on a lower-third box' : ''}`,
          operations: [{ op: 'update_text', index: t.index, ...(moved ? { position: cand.position } : {}), ...(boxed ? { style: cand.style, position: cand.position } : {}) }] };
        places.set(t.index, other.box);
        break;
      }
      problems.forEach((p, k) => issues.push({ severity: 'warning', code: p.code, time: r2(p.code === 'TEXT_LOW_CONTRAST' ? low.time : t.start), text: t.index, message: p.message,
        measured: { box: ink.box, ...(p.code === 'TEXT_LOW_CONTRAST' ? { contrast: low.ratio } : {}) }, ...(fix && k === 0 ? { fix } : fix ? { fixedBy: problems[0].code } : {}) }));
    }
    const need = Math.max(1, t.text.length / READ_CHARS_PER_SECOND + 0.3), on = end - t.start;
    if (on < need - 0.15) {
      const to = r3(Math.min(duration, t.start + need));
      issues.push({ severity: 'tip', code: 'TEXT_TOO_BRIEF', time: r2(t.start), text: t.index, message: `${label} is on screen for ${r2(on)} s; ${t.text.length} characters need about ${r2(need)} s to read.`,
        ...(to - t.start > on + 0.1 ? { fix: { label: `Keep it up for ${r2(to - t.start)} s`, operations: [{ op: 'update_text', index: t.index, end: to }] } } : {}) });
    }
  }
  return { issues, measured: { ...measured, size: `${w}x${h}`, safeZone: zone ? { platform, top: r3(zone.top), bottom: r3(zone.bottom), left: r3(zone.left), right: r3(zone.right), source: zone.source } : null, captionBox: captionBand } };
}

// ---------------------------------------------------------------- fixes

/**
 * Operations the finish loop may apply without asking: nothing is removed but measured silence, nothing is reordered,
 * and no cut moves except one that is inside a spoken word. (beat_sync re-times every cut: never safe.)
 */
const SAFE_OPS = new Set(['trim', 'set_options', 'update_text', 'remove_text', 'remove_marker', 'delete_range', 'remove_ranges']);
/** Codes whose fix is a matter of taste, re-times the cuts or removes footage: only with apply:"all". */
const CREATIVE_CODES = new Set(['SHORT_SHOT', 'LONG_SHOT', 'JUMP_CUT', 'WEAK_HOOK', 'FINALE_FADE', 'ABRUPT_END', 'OFF_BEAT', 'BLACK_FRAMES']);
/** Codes whose cut is safe: measured silence. Any other cut is creative. */
const SAFE_DELETE = new Set(['DEAD_AIR']);
/** Codes whose trim is safe: a cut moved out of a spoken word, a last shot that lets its sentence finish. */
const SAFE_TRIM = new Set(['CUT_MID_WORD', 'ENDS_MID_SENTENCE']);
export function fixKind(issue) {
  const ops = issue?.fix?.operations;
  if (!Array.isArray(ops) || !ops.length) return null;
  if (issue.intended) return null;
  if (issue.fix.creative || CREATIVE_CODES.has(issue.code)) return 'creative';
  if (ops.some(o => !SAFE_OPS.has(o?.op) || (['delete_range', 'remove_ranges'].includes(o.op) && !SAFE_DELETE.has(issue.code)) || (o.op === 'trim' && !SAFE_TRIM.has(issue.code)))) return 'creative';
  return 'safe';
}
export const fixSignature = issue => `${issue.code}|${JSON.stringify(issue.fix?.operations ?? null)}`;
/**
 * The fixes one pass applies, in an order that keeps them valid: options and texts first, removals from the
 * end backwards (an earlier one would renumber the later ones), trims next (they name a shot by id), cuts last
 * (a cut splits a shot; dead air is cut in SOURCE seconds, so the trims before it do not move it).
 */
export function planFixes(issues, { apply = 'safe', tried = new Set(), max = 40 } = {}) {
  const picked = [];
  for (const issue of issues) {
    const kind = fixKind(issue);
    if (!kind || (kind === 'creative' && apply !== 'all')) continue;
    const signature = fixSignature(issue);
    if (tried.has(signature) || picked.some(p => p.signature === signature)) continue;
    picked.push({ signature, kind, code: issue.code, time: issue.time ?? null, label: issue.fix.label ?? issue.code, operations: issue.fix.operations, ...(issue.fix.cut ? { cut: issue.fix.cut } : {}) });
  }
  const has = (p, op) => p.operations.some(o => o.op === op);
  const rank = p => (has(p, 'delete_range') || has(p, 'remove_ranges') ? 3 : has(p, 'trim') ? 2 : has(p, 'remove_text') || has(p, 'remove_marker') ? 1 : 0);
  // removals and cuts run from the end backwards: an earlier one would renumber or move the later ones
  const at = p => Math.max(...p.operations.map(o => (o.op === 'delete_range' ? o.from : o.op === 'remove_text' || o.op === 'remove_marker' ? o.index : -1)));
  return picked.sort((a, b) => rank(a) - rank(b) || at(b) - at(a)).slice(0, max);
}

/** Score, grade and counts of a list of issues on top of the ship gate's verdict. */
export function verdictWith(base, extra, gradeOf) {
  const weight = { error: 20, warning: 8, tip: 2 };
  const issues = [...base.issues, ...extra];
  const order = { error: 0, warning: 1, tip: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity] || (a.time ?? 0) - (b.time ?? 0));
  const counted = issues.filter(i => !i.intended);
  const errors = counted.filter(i => i.severity === 'error').length, warnings = counted.filter(i => i.severity === 'warning').length;
  const score = clamp(Math.round(base.score - extra.reduce((s, i) => s + weight[i.severity], 0)), 0, 100);
  return { pass: base.pass && !extra.some(i => i.severity === 'error'), score, grade: gradeOf(score, errors, warnings), errors, warnings, tips: issues.filter(i => i.severity === 'tip').length, issues };
}

/**
 * The moments of the before/after sheet, in seconds of each FILE. marks = [{time, rows}]: a fix's time on the
 * timeline of the version it was measured on (rows = layout(clips) of that version; a later pass measures the edit an
 * earlier pass changed). Each mark is followed through the clips to the same source frame in the first and the last
 * version, so trims and cuts of every pass are taken into account; the brand intro of each file is added.
 * first/last = {rows, intro, fileDuration}. Without two marks: four moments spread over the first version.
 */
export function proofTimes({ marks = [], first, last, max = 6 }) {
  const end = rows => rows.at(-1)?.timelineEnd ?? 0;
  const follow = (t, rows, to) => mapTime(t, rows, to.rows) ?? (end(rows) ? t * end(to.rows) / end(rows) : 0);
  const moments = [];
  for (const m of marks) {
    if (!Number.isFinite(m.time) || !m.rows?.length) continue;
    const before = follow(m.time, m.rows, first);
    if (moments.some(x => Math.abs(x.before - before) < 0.1)) continue;
    moments.push({ before, after: follow(m.time, m.rows, last) });
  }
  moments.sort((a, b) => a.before - b.before);
  const chosen = moments.length >= 2 ? moments.slice(0, max)
    : Array.from({ length: 4 }, (_, k) => { const before = end(first.rows) * (k + 0.5) / 4; return { before, after: follow(before, first.rows, last) }; });
  const inFile = (v, side) => { const room = Number.isFinite(side.fileDuration) ? side.fileDuration : (side.intro ?? 0) + end(side.rows); return r3(clamp((side.intro ?? 0) + v + 0.05, 0, Math.max(0, room - 0.1))); };
  return chosen.map(m => ({ before: inFile(m.before, first), after: inFile(m.after, last) }));
}

/**
 * Before/after proof: one row of frames from the first render, one from the last, at the same moments.
 * times = [{before, after}] (seconds in each file); at most 6 columns. Returns the JPEG path.
 */
export async function proofSheet({ before, after, times, output, vertical = false, tools = findFfmpegTools(), drawtext = true, views = {} }) {
  const cols = times.slice(0, 6);
  if (!cols.length) return null;
  const w = vertical ? 180 : 320, h = vertical ? 320 : 180;
  const args = ['-hide_banner', '-nostdin', '-v', 'error', '-y'], parts = [], cells = [];
  const tile = (file, time, tag, k) => {
    const i = cells.length;
    args.push('-ss', Math.max(0, time).toFixed(3), '-protocol_whitelist', 'file,pipe', '-threads', '1', '-i', file);
    const label = drawtext ? `,drawtext=text='${tag} ${time.toFixed(1)}s':fontcolor=white:fontsize=${Math.round(h / 11)}:box=1:boxcolor=${tag === 'before' ? '0x8A1C1C' : '0x1C6B2A'}@0.85:boxborderw=5:x=6:y=6` : '';
    parts.push(`[${i}:v:0]trim=end_frame=1,${views[tag] ?? ''}scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=0x101315,setsar=1,format=yuv420p${label}[c${i}]`);
    cells.push({ name: `[c${i}]`, x: k * w, y: tag === 'before' ? 0 : h });
  };
  cols.forEach((t, k) => tile(before, t.before, 'before', k));
  cols.forEach((t, k) => tile(after, t.after, 'after', k));
  parts.push(`${cells.map(c => c.name).join('')}xstack=inputs=${cells.length}:layout=${cells.map(c => `${c.x}_${c.y}`).join('|')}${JPEG}[out]`);
  await fs.mkdir(path.dirname(output), { recursive: true });
  const { err } = await capture(tools, [...args, '-filter_complex', parts.join(';'), '-map', '[out]', '-frames:v', '1', '-q:v', '4', output], { maxBytes: 1024, timeoutMs: 120_000 });
  try { await fs.access(output); } catch { throw new StudioError('WATCH_PROOF', `The before/after sheet could not be made. ${err}`.trim()); }
  return output;
}
