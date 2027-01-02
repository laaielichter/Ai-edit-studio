// Pro tools: pure logic for retake detection, censoring, redaction regions, scene splitting,
// the ship gate (studio_check), render estimates, story variables and caption localisation.
// No FFmpeg and no project state in here, so every function is unit-testable.
import { bare, splitWords } from '../public/transcript.js';
import { layout, LIMITS, framingMap, INSET_POSITIONS } from '../public/edit-ops.js';
export { framingMap };
import { sentences } from './clips.mjs';

const r3 = v => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------------------------------------------------------------- retakes

/** Longest common subsequence length of two token arrays. */
function lcs(a, b) {
  const row = new Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    let diag = 0;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = a[i - 1] === b[j - 1] ? diag + 1 : Math.max(row[j], row[j - 1]);
      diag = keep;
    }
  }
  return row[b.length];
}

/**
 * Repeated takes in a transcript: a sentence (or false start) that is said again right after it.
 * A take is "repeated" when the next phrases start with the same words: the first `window` words
 * of both are compared (order-preserving overlap). The LAST take is kept by default, as editors do.
 * Returns [{ remove:{from,to,start,end,text}, keep:{from,to,text}, similarity, reason }].
 */
export function findRetakes(words, { minWords = 3, similarity = 0.7, lookahead = 3, window = 8, keep = 'last' } = {}) {
  const spans = sentences(words).map(s => ({ ...s, tokens: words.slice(s.from, s.to + 1).map(w => bare(w.text)).filter(Boolean) }));
  const text = s => words.slice(s.from, s.to + 1).map(w => w.text).join(' ').replace(/\s+([,.!?;:])/g, '$1');
  const out = [], removed = new Set();
  for (let i = 0; i < spans.length; i++) {
    if (removed.has(i)) continue;
    const a = spans[i];
    if (a.tokens.length < Math.min(2, minWords)) continue;
    for (let j = i + 1; j <= Math.min(spans.length - 1, i + lookahead); j++) {
      const b = spans[j];
      if (removed.has(j)) continue;
      const n = Math.min(a.tokens.length, b.tokens.length, window);
      if (n < 2) continue;
      const headA = a.tokens.slice(0, n), headB = b.tokens.slice(0, n);
      const score = lcs(headA, headB) / n;
      // A false start is short and cut off ("So today we're going to—"); it only needs its own words to return.
      const falseStart = a.tokens.length < minWords && a.tokens.length >= 2 && headA.every((t, k) => t === headB[k]);
      if (!(falseStart || (n >= minWords && score >= similarity))) continue;
      // Everything from the abandoned take up to the take that is kept goes: the takes in between are retakes too.
      const drop = keep === 'first' ? spans.slice(i + 1, j + 1) : spans.slice(i, j);
      const kept = keep === 'first' ? a : b;
      for (let k = keep === 'first' ? i + 1 : i; k <= (keep === 'first' ? j : j - 1); k++) removed.add(k);
      const first = drop[0], last = drop.at(-1);
      out.push({ remove: { from: first.from, to: last.to, start: r3(first.start), end: r3(last.end), text: drop.map(text).join(' ').slice(0, 240) },
        keep: { from: kept.from, to: kept.to, text: text(kept).slice(0, 240) }, similarity: Math.round(score * 100) / 100, reason: falseStart ? 'false start' : 'repeated take' });
      if (keep !== 'first') break;
    }
  }
  // Stutters inside a sentence: "I think I think the best…" — the same 2–5 words twice in a row; the first run goes.
  const tokens = words.map(w => bare(w.text));
  const taken = i => out.some(r => i >= r.remove.from && i <= r.remove.to);
  for (let i = 0; i < words.length - 3; i++) {
    for (let n = 5; n >= 2; n--) {
      if (i + 2 * n > words.length) continue;
      let same = true;
      for (let k = 0; k < n && same; k++) same = Boolean(tokens[i + k]) && tokens[i + k] === tokens[i + n + k] && !/[.!?。！？]$/.test(words[i + k].text);
      // Two-word runs must hold a real word: "no no" or "very very" style emphasis of one short word is left alone.
      if (!same || taken(i) || taken(i + n) || (words[i + n].start - words[i + n - 1].end) > 2 || (n === 2 && tokens[i].length + tokens[i + 1].length < 5)) continue;
      const run = (a, b) => words.slice(a, b).map(w => w.text).join(' ');
      out.push({ remove: { from: i, to: i + n - 1, start: r3(words[i].start), end: r3(words[i + n - 1].end), text: run(i, i + n) }, keep: { from: i + n, to: i + 2 * n - 1, text: run(i + n, i + 2 * n) }, similarity: 1, reason: 'stutter' });
      i += n - 1; break;
    }
  }
  return out.sort((a, b) => a.remove.start - b.remove.start);
}

// ---------------------------------------------------------------- censor

/** Small built-in lists: strong language that platforms demonetise. Users add their own words (names, brands). */
export const CENSOR_LISTS = Object.freeze({
  en: ['fuck', 'fucking', 'fucked', 'fucker', 'fuckers', 'motherfucker', 'motherfucking', 'shit', 'shitty', 'bullshit', 'bitch', 'bitches', 'asshole', 'assholes', 'bastard', 'dick', 'dickhead', 'cunt', 'pussy', 'cock', 'goddamn', 'damn', 'piss', 'pissed', 'slut', 'whore', 'wanker', 'twat', 'bollocks', 'crap'],
  nl: ['kut', 'kutzooi', 'klote', 'klootzak', 'lul', 'eikel', 'godverdomme', 'verdomme', 'tering', 'tyfus', 'kanker', 'hoer', 'slet', 'shit', 'fuck', 'fucking', 'schijt', 'sodemieter', 'mongool', 'flikker'],
});

/** "f***": first letter kept, rest starred; punctuation around the word stays. */
export function maskWord(text) {
  return String(text).replace(/[\p{L}\p{N}][\p{L}\p{N}']*/u, m => { const chars = [...m]; return chars[0] + '*'.repeat(Math.max(1, chars.length - 1)); });
}
const MASK_TOKEN_RE = /[\p{L}\p{N}][\p{L}\p{M}\p{N}']*/gu;
const MASK_CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
/** One masked entry: a word, or a phrase as bare words joined by one space. */
const maskKey = w => String(w ?? '').split(/\s+/).map(bare).filter(Boolean).join(' ');
/** Star text[a, b): the first character stays, the rest becomes '*' (the length in UTF-16 units is kept). */
function starSpan(text, a, b) {
  const chars = [...text.slice(a, b)];
  const out = chars.length === 1 ? '*'.repeat(chars[0].length) : chars[0] + chars.slice(1).map(c => '*'.repeat(c.length)).join('');
  return text.slice(0, a) + out + text.slice(b);
}
/**
 * Mask the censored words and phrases of `text` (`set` from censorSet). A phrase is starred only where all its words
 * follow each other, so censoring "John Smith" leaves a lone "John" alone. Words are letters and digits, so
 * "damn-it" holds "damn"; Chinese, Japanese and Korean entries are found inside the text (no spaces between words).
 */
export function maskText(text, set) {
  if (!set?.size) return text;
  let out = String(text);
  for (const entry of set) {
    if (!MASK_CJK_RE.test(entry)) continue;
    const needle = entry.replace(/\s+/g, '');
    for (let at = out.indexOf(needle); at >= 0; at = out.indexOf(needle, at + needle.length)) out = starSpan(out, at, at + needle.length);
  }
  const tokens = [...out.matchAll(MASK_TOKEN_RE)].map(m => ({ a: m.index, b: m.index + m[0].length, key: bare(m[0]) }));
  const longest = Math.max(1, ...[...set].map(e => e.split(' ').length));
  for (let i = 0; i < tokens.length; i++) {
    for (let n = Math.min(longest, tokens.length - i); n >= 1; n--) {
      if (!set.has(tokens.slice(i, i + n).map(t => t.key).join(' '))) continue;
      for (const t of tokens.slice(i, i + n)) out = starSpan(out, t.a, t.b);
      i += n - 1; break;
    }
  }
  return out;
}
/** Mask a caption that is a list of timed words: phrases may run across words. Returns the words with masked text. */
export function maskWordList(words, set) {
  if (!set?.size || !Array.isArray(words)) return words;
  const texts = words.map(w => String(w?.text ?? '')), joined = maskText(texts.join(' '), set);
  let at = 0;
  return words.map((w, i) => { const text = joined.slice(at, at + texts[i].length); at += texts[i].length + 1; return { ...w, text }; });
}
export const censorSet = words => new Set((words ?? []).map(maskKey).filter(Boolean));

/** Words of a transcript that match the list → source-timed ranges (padded a little so no consonant survives). */
export function findCensorRanges(words, set, { pad = 0.04, sourceIndex = 0, mode = 'bleep' } = {}) {
  const out = [];
  words.forEach((w, i) => {
    if (!set.has(bare(w.text))) return;
    const start = Math.max(words[i - 1]?.end ?? 0, w.start - pad), end = Math.min(words[i + 1]?.start ?? Infinity, w.end + pad);
    const prev = out.at(-1);
    if (prev && start - prev.end < 0.05) prev.end = r3(Math.max(prev.end, end));
    else out.push({ sourceIndex, start: r3(Math.max(0, start)), end: r3(Math.max(end, start + 0.08)), mode, word: bare(w.text), index: i });
  });
  return out;
}

export function normalizeBleeps(rows = []) {
  if (!Array.isArray(rows) || rows.length > 400) throw new Error('At most 400 bleeps.');
  return rows.map((b, i) => {
    const sourceIndex = Number(b?.sourceIndex), start = Number(b?.start), end = Number(b?.end), mode = b?.mode ?? 'bleep';
    if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= LIMITS.sources) throw new Error(`Bleep ${i + 1}: unknown source.`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || end - start > 30) throw new Error(`Bleep ${i + 1}: use 0 ≤ start < end (source seconds, at most 30 s).`);
    if (!['bleep', 'mute'].includes(mode)) throw new Error(`Bleep ${i + 1}: mode bleep or mute.`);
    return { sourceIndex, start: r3(start), end: r3(end), mode };
  }).sort((a, b) => a.sourceIndex - b.sourceIndex || a.start - b.start);
}
export function normalizeMaskWords(rows = []) {
  if (!Array.isArray(rows) || rows.length > 200) throw new Error('At most 200 masked words.');
  return [...new Set(rows.map(maskKey).filter(Boolean))].map(w => w.slice(0, 80));
}

/**
 * Source-timed ranges → the timeline ranges where they are heard in this edit (speed and cuts followed).
 * Pass `windows` (render.mjs audioWindows) to follow the SOUND of each shot: a J- or L-cut plays source audio
 * from before or after the shot's picture, and a word heard there must be found there too.
 */
export function timelineRanges(ranges, clips, windows = null) {
  const out = [];
  layout(clips).forEach((row, i) => {
    const speed = row.speed || 1, w = windows?.[i];
    const from = w ? w.aStart : row.start, to = w ? w.aEnd : row.end, at = row.timelineStart + (w ? w.shiftIn : 0);
    for (const r of ranges) {
      if (r.sourceIndex !== row.sourceIndex) continue;
      const a = Math.max(from, r.start), b = Math.min(to, r.end);
      if (b - a < 0.02) continue;
      out.push({ ...r, start: r3(at + (a - from) / speed), end: r3(at + (b - from) / speed) });
    }
  });
  return out.sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------- redaction regions

export const REGION_MODES = Object.freeze(['blur', 'pixelate', 'box']);
export function normalizeRegions(rows = []) {
  if (!Array.isArray(rows) || rows.length > 20) throw new Error('At most 20 regions.');
  return rows.map((g, i) => {
    const f = (v, name, a = 0, b = 1) => { const x = Number(v); if (!Number.isFinite(x) || x < a || x > b) throw new Error(`Region ${i + 1}: ${name} must be ${a}–${b}.`); return r3(x); };
    const x = f(g?.x, 'x'), y = f(g?.y, 'y'), w = f(g?.w, 'w', 0.01, 1), h = f(g?.h, 'h', 0.01, 1);
    if (x + w > 1.0005 || y + h > 1.0005) throw new Error(`Region ${i + 1}: x + w and y + h must stay inside the frame (≤ 1).`);
    const start = g?.start === undefined ? 0 : f(g.start, 'start', 0, LIMITS.editSeconds);
    const end = g?.end === undefined || g.end === null ? null : f(g.end, 'end', 0, LIMITS.editSeconds);
    if (end !== null && end <= start) throw new Error(`Region ${i + 1}: end must be after start.`);
    const mode = g?.mode ?? 'blur';
    if (!REGION_MODES.includes(mode)) throw new Error(`Region ${i + 1}: mode ${REGION_MODES.join(', ')}.`);
    const color = g?.color === undefined || g.color === '' ? '#000000' : String(g.color).toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(color)) throw new Error(`Region ${i + 1}: color must be #rrggbb.`);
    return { x, y, w: Math.min(w, r3(1 - x)), h: Math.min(h, r3(1 - y)), start, end, mode, strength: g?.strength === undefined ? 0.7 : f(g.strength, 'strength'), color, label: String(g?.label ?? '').replace(/[\r\n\t]+/g, ' ').slice(0, 60) };
  });
}

export function normalizeInsets(rows = []) {
  if (!Array.isArray(rows) || rows.length > 3) throw new Error('At most 3 insets.');
  return rows.map((g, i) => {
    const f = (v, name, a = 0, b = 1) => { const x = Number(v); if (v === null || v === '' || !Number.isFinite(x) || x < a || x > b) throw new Error(`Inset ${i + 1}: ${name} must be ${a}–${b}.`); return r3(x); };
    const x = f(g?.x, 'x'), y = f(g?.y, 'y'), w = f(g?.w, 'w', 0.02, 1), h = f(g?.h, 'h', 0.02, 1);
    if (x + w > 1.0005 || y + h > 1.0005) throw new Error(`Inset ${i + 1}: x + w and y + h must stay inside the picture (≤ 1).`);
    const position = g?.position ?? 'top';
    if (!INSET_POSITIONS.includes(position)) throw new Error(`Inset ${i + 1}: position ${INSET_POSITIONS.join(', ')}.`);
    if (g?.sourceIndex !== undefined && g.sourceIndex !== null && (!Number.isInteger(g.sourceIndex) || g.sourceIndex < 0 || g.sourceIndex >= LIMITS.sources)) throw new Error(`Inset ${i + 1}: sourceIndex is not a source.`);
    return { x, y, w: Math.min(w, r3(1 - x)), h: Math.min(h, r3(1 - y)), position, size: g?.size === undefined ? 1 : f(g.size, 'size', 0.15, 1), ...(Number.isInteger(g?.sourceIndex) ? { sourceIndex: g.sourceIndex } : {}) };
  });
}

/** Width/height of a source picture (16:9 when it is unknown). */
export function sourceAspect(source) {
  const w = Number(source?.video?.width), h = Number(source?.video?.height);
  return w > 0 && h > 0 ? w / h : 16 / 9;
}

/**
 * Regions are drawn on the widescreen (16:9) frame, the frame of the editor's monitor. This maps one region from
 * that frame to another framing of the same source: every map in `refMaps` (source → 16:9 frame) and `outMaps`
 * (source → output frame) is tried, and the result covers all of them. Returns {x, y, w, h} in output fractions,
 * or null when the region is not in the picture of this output.
 */
export function mapRegionRect(g, refMaps, outMaps) {
  const clamp = v => Math.max(0, Math.min(1, v));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const ref of refMaps) {
    const u0 = clamp((g.x - ref.bx) / ref.kx), u1 = clamp((g.x + g.w - ref.bx) / ref.kx);
    const v0 = clamp((g.y - ref.by) / ref.ky), v1 = clamp((g.y + g.h - ref.by) / ref.ky);
    if (u1 - u0 < 1e-4 || v1 - v0 < 1e-4) continue;
    for (const out of outMaps) {
      const X0 = clamp(out.kx * u0 + out.bx), X1 = clamp(out.kx * u1 + out.bx), Y0 = clamp(out.ky * v0 + out.by), Y1 = clamp(out.ky * v1 + out.by);
      if (X1 - X0 < 1e-3 || Y1 - Y0 < 1e-3) continue;
      x0 = Math.min(x0, X0); y0 = Math.min(y0, Y0); x1 = Math.max(x1, X1); y1 = Math.max(y1, Y1);
    }
  }
  return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
}

/**
 * The regions of the programme, per shot, in the coordinates of one output: a vertical or square render fits the
 * picture differently than the widescreen frame the regions were drawn on, so each region is mapped through the
 * framing of every shot it overlaps (and limited to that shot's time). `framing(clip)` returns
 * {ref: [maps], out: [maps]}; `windows` are the shots' timeline [start, end].
 */
export function regionsForFrame(regions, clips, windows, framing) {
  const out = [];
  clips.forEach((clip, i) => {
    const [ws, we] = windows[i], maps = framing(clip);
    // A shot whose framing moves along camera points gives `slices` [{from, to, ref, out}] in seconds of the shot: each is mapped by itself.
    for (const part of maps.slices ?? [{ from: 0, to: we - ws, ...maps }]) for (const g of regions) {
      const start = Math.max(ws + part.from, g.start ?? 0), end = Math.min(ws + part.to, we, g.end ?? Infinity);
      if (!(end - start > 0.001)) continue;
      const rect = mapRegionRect(g, part.ref, part.out);
      if (rect) out.push({ ...g, ...rect, start, end });
    }
  });
  return out;
}

/**
 * Filtergraph lines that cover the regions on pad `input`; returns { lines, output }.
 * Times are in the time base of the graph: pass `offset`/`duration` for a segment of a longer programme.
 */
export function regionFilter(regions, { input, width, height, offset = 0, duration, prefix = 'rg' }) {
  const lines = []; let current = input;
  regions.forEach((g, k) => {
    const a = Math.max(0, g.start - offset), b = Math.min(duration, (g.end ?? Infinity) - offset);
    if (!(b - a > 0.01)) return;
    const even = v => Math.max(2, Math.round(v / 2) * 2);
    const w = Math.min(even(g.w * width), width), h = Math.min(even(g.h * height), height);
    const x = Math.min(Math.round(g.x * width / 2) * 2, width - w), y = Math.min(Math.round(g.y * height / 2) * 2, height - h);
    const enable = `enable='between(t,${a.toFixed(3)},${b.toFixed(3)})'`;
    if (g.mode === 'box') {
      lines.push(`[${current}]drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=0x${g.color.slice(1)}:t=fill:${enable}[${prefix}${k}]`);
    } else {
      const cover = g.mode === 'pixelate'
        ? (() => { const cell = Math.max(4, Math.round(Math.min(w, h) * (0.04 + 0.16 * g.strength))); return `scale=${Math.max(2, Math.round(w / cell))}:${Math.max(2, Math.round(h / cell))}:flags=area,scale=${w}:${h}:flags=neighbor`; })()
        // boxblur's radius may not exceed half the smaller plane side (chroma is half size in yuv420p).
        : (() => { const radius = Math.max(2, Math.min(Math.floor(Math.min(w, h) / 4) - 1, Math.round(Math.min(w, h) * (0.05 + 0.2 * g.strength)))); return `boxblur=luma_radius=${radius}:luma_power=2:chroma_radius=${Math.max(1, Math.floor(radius / 2))}:chroma_power=2`; })();
      lines.push(`[${current}]split=2[${prefix}${k}a][${prefix}${k}b]`);
      lines.push(`[${prefix}${k}b]crop=${w}:${h}:${x}:${y},${cover}[${prefix}${k}c]`);
      lines.push(`[${prefix}${k}a][${prefix}${k}c]overlay=x=${x}:y=${y}:${enable}[${prefix}${k}]`);
    }
    current = `${prefix}${k}`;
  });
  return { lines, output: current };
}

// ---------------------------------------------------------------- scene splitting

/** Shots of one pre-cut source from its measured scene cuts; short flashes join their neighbour. */
export function sceneShots(source, sourceIndex, { minShot = 0.8, from = 0, to = Infinity, maxShots = LIMITS.clips } = {}) {
  const end = Math.min(source.duration, to), begin = Math.max(0, from);
  const cuts = [...new Set((source.scenes ?? []).filter(t => t > begin + minShot && t < end - minShot))].sort((a, b) => a - b);
  const points = [begin];
  for (const t of cuts) if (t - points.at(-1) >= minShot) points.push(t);
  points.push(end);
  let shots = points.slice(0, -1).map((t, i) => ({ sourceIndex, start: r3(t), end: r3(points[i + 1]) })).filter(s => s.end - s.start >= LIMITS.minSource);
  // Too many shots for one edit: join the shortest neighbours until it fits.
  while (shots.length > maxShots) {
    let k = 0;
    for (let i = 1; i < shots.length - 1; i++) if (shots[i].end - shots[i].start < shots[k].end - shots[k].start) k = i;
    const into = k === 0 ? 1 : k - 1;
    shots[into] = { sourceIndex, start: Math.min(shots[into].start, shots[k].start), end: Math.max(shots[into].end, shots[k].end) };
    shots.splice(k, 1);
  }
  return shots;
}

// ---------------------------------------------------------------- ship gate

/** What each platform accepts. Seconds, MiB and the aspect the feed shows full-screen. */
export const PLATFORM_SPECS = Object.freeze({
  shorts: { name: 'YouTube Shorts', maxSeconds: 180, aspect: '9:16', loudness: -14, maxMiB: 2048 },
  tiktok: { name: 'TikTok', maxSeconds: 600, aspect: '9:16', loudness: -14, maxMiB: 287 },
  reels: { name: 'Instagram Reels', maxSeconds: 180, aspect: '9:16', loudness: -14, maxMiB: 4096 },
  story: { name: 'Instagram Story', maxSeconds: 60, aspect: '9:16', loudness: -14, maxMiB: 4096 },
  feed: { name: 'Instagram feed', maxSeconds: 3600, aspect: '4:5', loudness: -14, maxMiB: 4096 },
  youtube: { name: 'YouTube', maxSeconds: 43200, aspect: '16:9', loudness: -14, maxMiB: 262144 },
  x: { name: 'X', maxSeconds: 140, aspect: '16:9', loudness: -14, maxMiB: 512 },
  linkedin: { name: 'LinkedIn', maxSeconds: 600, aspect: '16:9', loudness: -14, maxMiB: 5120 },
  whatsapp: { name: 'WhatsApp', maxSeconds: 180, aspect: 'any', loudness: -14, maxMiB: 16 },
  podcast: { name: 'Podcast video', maxSeconds: 14400, aspect: '16:9', loudness: -16, maxMiB: 262144 },
  // Sources checked 2027-01-02:
  // Pinterest Idea ad (9:16, 5 min, 100 MiB web / 2 GB app, no published LUFS):
  //   https://help.pinterest.com/en/business/article/pinterest-product-specs
  // Snapchat Single Image or Video ad (9:16, 3-180 s on the ad formats page, 1 GB, -16 LUFS):
  //   https://businesshelp.snapchat.com/s/article/top-snap-specs
  //   https://forbusiness.snapchat.com/advertising/ad-formats
  // Threads API video post (300 s, 1 GB, 9:16 recommended, no published LUFS):
  //   https://developers.facebook.com/documentation/threads/posts
  pinterest: { name: 'Pinterest', maxSeconds: 300, aspect: '9:16', loudness: -14, maxMiB: 100 },
  snapchat: { name: 'Snapchat', maxSeconds: 180, aspect: '9:16', loudness: -16, maxMiB: 1024 },
  threads: { name: 'Threads', maxSeconds: 300, aspect: '9:16', loudness: -14, maxMiB: 1024 },
});
const ASPECT_RATIOS = { '9:16': 9 / 16, '16:9': 16 / 9, '4:5': 4 / 5, '1:1': 1 };
export const gradeOf = (score, errors, warnings) => errors ? (score >= 65 ? 'B' : 'C') : score >= 95 && !warnings ? 'AAA' : score >= 88 ? 'AA' : score >= 78 ? 'A' : score >= 65 ? 'B' : 'C';

/** Notes that describe a deliberate choice, not a defect: they never lower the grade. */
const INTENDED = new Set(['QC_DARK_SCENE', 'QC_STILL_SCENE', 'BITRATE_LOW', 'NO_TEXT', 'NO_MUSIC', 'NO_CAPTIONS']);

/**
 * One verdict from the edit review, the measured render and the platform's rules.
 * review = reviewEdit() result; qc = judgeQc() result (or null when nothing was rendered).
 */
export function shipCheck({ review, qc = null, exportItem = null, revision, platform = null, duration, loudnessTarget = -14, renderWarnings = [] }) {
  const issues = [];
  const add = (severity, code, message, fix) => issues.push({ severity, code, message, ...(fix ? { fix } : {}), ...(INTENDED.has(code) ? { intended: true } : {}) });
  for (const i of review?.issues ?? []) add(i.severity === 'error' ? 'error' : i.severity === 'warning' ? 'warning' : 'tip', i.code, i.message, i.fix);
  if (!exportItem) add('error', 'NOT_RENDERED', 'No finished render of this edit yet.', { tool: 'studio_render', arguments: { formats: [platform && PLATFORM_SPECS[platform]?.aspect === '9:16' ? 'vertical' : 'landscape'] } });
  else {
    if (exportItem.revision !== revision) add('warning', 'EXPORT_STALE', `The checked render is of revision ${exportItem.revision}; the edit is now at revision ${revision}. Render again before shipping.`, { tool: 'studio_render' });
    if (exportItem.format === 'preview') add('warning', 'PREVIEW_ONLY', 'Only a preview render exists; previews are low resolution and not for publishing.', { tool: 'studio_render' });
    for (const i of qc?.issues ?? []) add(i.severity === 'error' ? 'error' : i.severity === 'warning' ? 'warning' : 'tip', i.code?.startsWith('QC_') ? i.code : `QC_${i.code ?? 'NOTE'}`, i.message, i.fix);
  }
  const spec = platform ? PLATFORM_SPECS[platform] : null;
  if (spec) {
    if (duration > spec.maxSeconds + 0.05) add('error', 'PLATFORM_TOO_LONG', `${spec.name} accepts at most ${spec.maxSeconds} s; this edit is ${duration.toFixed(1)} s.`, { tool: 'studio_fit_duration', arguments: { target: spec.maxSeconds - 1 } });
    if (exportItem?.width && exportItem?.height && spec.aspect !== 'any') {
      const ratio = exportItem.width / exportItem.height, want = ASPECT_RATIOS[spec.aspect];
      if (Math.abs(ratio - want) / want > 0.03) add('warning', 'PLATFORM_ASPECT', `${spec.name} shows ${spec.aspect} full-screen; this render is ${exportItem.width}×${exportItem.height}.`, { tool: 'studio_render', arguments: { formats: [spec.aspect === '9:16' ? 'vertical' : spec.aspect === '4:5' ? 'portrait' : spec.aspect === '1:1' ? 'square' : 'landscape'] } });
    }
    if (exportItem?.bytes > spec.maxMiB * 1024 * 1024) add('error', 'PLATFORM_TOO_LARGE', `${spec.name} accepts at most ${spec.maxMiB} MiB; this file is ${(exportItem.bytes / 1048576).toFixed(1)} MiB.`, spec.maxMiB <= 16 ? { tool: 'studio_render', arguments: { formats: ['whatsapp'] } } : undefined);
    if (Number.isFinite(loudnessTarget) && Math.abs(loudnessTarget - spec.loudness) > 1.5) add('tip', 'PLATFORM_LOUDNESS', `${spec.name} plays at about ${spec.loudness} LUFS; this edit masters to ${loudnessTarget} LUFS.`, { operations: [{ op: 'set_options', options: { loudnessTarget: spec.loudness } }] });
  }
  for (const w of renderWarnings) if (!/NVENC not available|Software encoding/i.test(w)) add('tip', 'RENDER_NOTE', String(w).slice(0, 240));
  const counted = issues.filter(i => !i.intended);
  const errors = counted.filter(i => i.severity === 'error').length, warnings = counted.filter(i => i.severity === 'warning').length;
  const base = Math.min(review?.score ?? 100, qc?.score ?? 100);
  const score = clamp(Math.round(base - (exportItem ? 0 : 20) - issues.filter(i => /^(EXPORT_STALE|PREVIEW_ONLY|PLATFORM_)/.test(i.code)).reduce((s, i) => s + (i.severity === 'error' ? 20 : i.severity === 'warning' ? 8 : 0), 0)), 0, 100);
  const grade = gradeOf(score, errors, warnings);
  const order = { error: 0, warning: 1, tip: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  return { pass: errors === 0 && Boolean(exportItem) && exportItem.revision === revision, score, grade, errors, warnings, tips: issues.filter(i => i.severity === 'tip').length,
    platform: spec ? { id: platform, ...spec } : null, issues,
    next: errors ? 'Fix the errors (each has a fix), render again and check again.' : !exportItem || exportItem.revision !== revision ? 'Render the current revision (studio_render), then check again.' : warnings ? 'Shippable; the warnings are worth one more pass.' : 'Ready to ship. Look at frames of the render before you report it as done.' };
}

// ---------------------------------------------------------------- estimates

/**
 * Predicted render time, file size and disk need per format. `history` = finished exports of this machine
 * ({width,height,fps,duration,renderSeconds,bytes}); with history the speed is calibrated, without it a
 * conservative software-encoder default is used.
 */
export function estimateRender({ duration, formats, presets, history = [], preview = false, effects = {} }) {
  const mp = f => f.width * f.height * (f.fps || 30) / 1e6; // megapixels per second of video
  const samples = history.filter(h => h.renderSeconds > 0 && h.duration > 0 && h.width && h.height);
  // seconds of work per (megapixel·fps·second); 0.035 ≈ libx264 "slow" on a mid-range CPU
  const rate = samples.length ? samples.reduce((s, h) => s + h.renderSeconds / (mp(h) * h.duration), 0) / samples.length : 0.035;
  const density = (() => { const s = history.filter(h => h.bytes > 0 && h.duration > 0 && h.width && h.height && h.format !== 'preview'); return s.length ? s.reduce((a, h) => a + h.bytes / (mp(h) * h.duration), 0) / s.length : 18_000; })();
  const heavy = 1 + (effects.stabilize ? 0.6 : 0) + (effects.captionsAnimated ? 0.08 : 0) + (effects.overlays ? 0.1 * Math.min(4, effects.overlays) : 0) + (effects.regions ? 0.05 * effects.regions : 0) + (effects.lut ? 0.05 : 0) + (effects.layers ? 0.04 * Math.min(10, effects.layers) : 0);
  const rows = formats.map(id => {
    if (id === 'stems') return { format: id, seconds: Math.round(duration * 0.25 + 4), bytes: Math.round(duration * 48000 * 6 * 4), note: 'WAV stems' };
    const p = preview ? { resolution: '1280x720', fps: 30 } : presets[id];
    const [width, height] = String(p.resolution).split('x').map(Number), fps = p.fps || 30;
    const f = { width, height, fps }; // HDR: 10 bit and HEVC take about three times as long
    const bytes = p.maxBytes ? Math.min(p.maxBytes, Math.round(density * mp(f) * duration)) : Math.round(density * mp(f) * duration * (preview ? 0.45 : 1));
    return { format: id, width, height, fps, seconds: Math.max(2, Math.round(rate * mp(f) * duration * heavy * (p.hdr ? 3 : 1) * (preview ? 0.5 : 1) + 2)), bytes };
  });
  const seconds = rows.reduce((s, r) => s + r.seconds, 0), bytes = rows.reduce((s, r) => s + r.bytes, 0);
  return { duration: r3(duration), formats: rows, totalSeconds: seconds, totalBytes: bytes, diskNeededBytes: Math.round(bytes * 2.2 + 64 * 1024 * 1024),
    calibrated: samples.length > 0, basis: samples.length ? `${samples.length} earlier render(s) on this computer` : 'default for a software encoder; the first render calibrates it',
    waitHint: seconds > 250 ? `Use studio_wait with timeoutSeconds 280 about ${Math.ceil(seconds / 280)} time(s).` : 'One studio_wait is enough.' };
}

// ---------------------------------------------------------------- story variables

const VAR = /\{\{\s*([A-Za-z_][A-Za-z0-9_.-]{0,39})\s*\}\}/g;
/** Names of the {{variables}} a story (or any JSON value) uses. */
export function storyVariables(value, found = new Set()) {
  if (typeof value === 'string') for (const m of value.matchAll(VAR)) found.add(m[1]);
  else if (Array.isArray(value)) value.forEach(v => storyVariables(v, found));
  else if (value && typeof value === 'object') Object.values(value).forEach(v => storyVariables(v, found));
  return found;
}
/**
 * Fill {{name}} in every string of a story. A string that is exactly one variable takes the value's own
 * type (so "beats": "{{beats}}" becomes a number). Missing variables are reported together, not one by one.
 */
export function fillStory(story, variables = {}) {
  const missing = new Set();
  const get = name => { if (!Object.hasOwn(variables, name) || variables[name] === null || variables[name] === undefined) { missing.add(name); return ''; } return variables[name]; };
  const walk = value => {
    if (typeof value === 'string') {
      const whole = value.match(/^\{\{\s*([A-Za-z_][A-Za-z0-9_.-]{0,39})\s*\}\}$/);
      if (whole) return get(whole[1]);
      return value.replace(VAR, (_, name) => String(get(name)));
    }
    if (Array.isArray(value)) return value.map(walk);
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v)]));
    return value;
  };
  const filled = walk(story);
  return { story: filled, missing: [...missing] };
}

// ---------------------------------------------------------------- localisation

/** Caption text for another language: replace keeps one line, bilingual stacks the translation under the original. */
export function localizeCaptions(captions, lines, { mode = 'replace' } = {}) {
  if (!Array.isArray(lines) || !lines.length) throw new Error('Give lines: one translated text per caption, in order, or [{i, text}].');
  const byIndex = new Map();
  lines.forEach((line, k) => {
    const i = typeof line === 'object' && line !== null ? Number(line.i) : k, text = typeof line === 'object' && line !== null ? line.text : line;
    if (!Number.isInteger(i) || i < 0 || i >= captions.length) throw new Error(`lines[${k}]: caption ${i} does not exist (0–${captions.length - 1}).`);
    const clean = String(text ?? '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) throw new Error(`lines[${k}]: empty text.`);
    byIndex.set(i, clean);
  });
  let changed = 0;
  const out = captions.map((c, i) => {
    if (!byIndex.has(i)) return c;
    changed++;
    const text = mode === 'bilingual' ? `${c.text} / ${byIndex.get(i)}` : byIndex.get(i);
    // Word timings belong to the original words; a translated line has none.
    const { words: _w, ...rest } = c;
    return { ...rest, text: [...text].slice(0, 180).join('') };
  });
  return { captions: out, changed, untranslated: captions.length - changed };
}

export { splitWords };
