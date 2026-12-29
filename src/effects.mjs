// Effect layers and pro colour in the render: turns the checked layers of public/effects.js into FFmpeg filters.
// Only numbers and files made here reach the filter graph, never text of a project.
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DATA_ROOT, safeResolveWithin } from './paths.mjs';
import { amountPath, colorFunction, cubeFile, gradeFunction, mapBox, maskBoxAt, normalizeGrade, trackedBox } from '../public/effects.js';
import { pathExpression, simplifyKeys } from './track.mjs';

const LUT_VERSION = 1;
/** Colour settings as a .cube file, made once per setting (the name is a hash of the content). */
export async function gradeLut(value) {
  const key = createHash('sha1').update(JSON.stringify([LUT_VERSION, value])).digest('hex').slice(0, 20);
  const dir = safeResolveWithin(DATA_ROOT, 'grades'), file = path.join(dir, `${key}.cube`);
  if (fsSync.existsSync(file)) return file;
  await fs.mkdir(dir, { recursive: true });
  const partial = path.join(dir, `.${randomUUID()}.partial`);
  await fs.writeFile(partial, cubeFile(value.type ? colorFunction(value) : gradeFunction(value)), 'utf8');
  await fs.rename(partial, file).catch(async e => { await fs.rm(partial, { force: true }); if (!fsSync.existsSync(file)) throw e; });
  return file;
}
/** Gives every graded shot and every colour layer its LUT file. */
export async function withGrades(clips, effects) {
  return {
    clips: await Promise.all(clips.map(async c => { const grade = normalizeGrade(c.grade); return grade ? { ...c, gradeFile: await gradeLut(grade) } : c; })),
    effects: await Promise.all(effects.map(async e => (colorFunction(e) ? { ...e, lutFile: await gradeLut({ type: e.type, settings: e.settings, color: e.color, color2: e.color2 }) } : e))),
  };
}

/** The flat colours of the comic effect; an HDR export has them in a LUT (colourFile). */
export const COMIC_COLOURS = "curves=all='0/0 0.12/0.05 0.2/0.3 0.38/0.36 0.46/0.6 0.66/0.66 0.74/0.88 1/1',eq=saturation=1.25";
const n = v => Number(Number(v).toFixed(4));
/** A pseudo-random number 0–1 that changes `rate` times a second, as an FFmpeg expression of time. */
const jump = (time, rate, seed) => `mod(abs(sin(floor((${time})*${rate})*${n(12.9898 + seed * 7.13)}+${n(seed * 3.7)}))*43758.5453,1)`;

/**
 * The filters of one layer: takes pad `input`, leaves its result on pad `output`. `level` is the strength the filters
 * are built for; blur and camera moves follow `amount` from moment to moment. `phase` = seconds since the layer began.
 */
function layerFilter(e, { input, output, width: w, height: h, fps, duration, level, amount, phase, prefix, filterPath }) {
  const u = Math.min(w, h) / 1080, even = v => Math.max(2, Math.round(v / 2) * 2), time = `t+${n(phase)}`;
  const one = chain => [`[${input}]${chain}[${output}]`];
  if (e.lutFile) return one(`lut3d=file='${filterPath(e.lutFile)}':interp=tetrahedral`);
  switch (e.type) {
    case 'sharpen': return one(`unsharp=7:7:${n(level * 2.2)}:7:7:0`);
    case 'glow': return [
      `[${input}]split=2[${prefix}g0][${prefix}g1]`,
      `[${prefix}g1]scale=${even(w / 4)}:${even(h / 4)}:flags=area,curves=all='0/0 0.45/0.02 0.75/0.55 1/1',gblur=sigma=${n(Math.max(1, 9 * u))}:steps=2,scale=${w}:${h}:flags=bicubic,format=gbrp[${prefix}g2]`,
      `[${prefix}g0]format=gbrp[${prefix}g3]`,
      `[${prefix}g3][${prefix}g2]blend=all_mode=screen:all_opacity=${n(Math.min(1, level * 1.1))},format=yuv420p[${output}]`];
    case 'vignette': return one(`vignette=angle=${n(0.15 + level * 0.95)}`);
    case 'grain': return one(`noise=c0s=${Math.max(1, Math.round(level * 46))}:c0f=t+u`);
    case 'vhs': return one(`chromashift=cbh=${Math.round(9 * u * level) + 1}:crh=${-Math.round(7 * u * level) - 1},gblur=sigma=${n(2.2 * u * level + 0.1)}:sigmaV=0.1,eq=saturation=${n(1 - 0.25 * level)}:contrast=${n(1 - 0.08 * level)}:brightness=${n(0.02 * level)},drawgrid=w=0:h=${Math.max(3, Math.round(4 * u))}:t=${Math.max(1, Math.round(1.4 * u))}:c=black@${n(0.22 * level)},noise=c0s=${Math.max(1, Math.round(20 * level))}:c0f=t`);
    case 'rgb': return one(`rgbashift=rh=${-Math.max(1, Math.round(26 * u * level))}:bh=${Math.max(1, Math.round(26 * u * level))}:edge=smear,format=yuv420p`);
    case 'glitch': {
      // Slices of the picture jump sideways about twelve times a second; colours are split.
      const lines = [`[${input}]rgbashift=rh=${-Math.max(1, Math.round(18 * u * level))}:gv=${Math.round(4 * u * level)}:bh=${Math.max(1, Math.round(18 * u * level))}:edge=smear,format=yuv420p,split=4[${prefix}s0][${prefix}s1][${prefix}s2][${prefix}s3]`];
      for (const k of [1, 2, 3]) {
        const sh = even(h * [0, 0.05, 0.11, 0.03][k]), y = `2*floor(${h - sh}*${jump(time, 11 + k, k)}/2)`;
        lines.push(`[${prefix}s${k}]crop=${w}:${sh}:0:'${y}'[${prefix}c${k}]`);
        lines.push(`[${k === 1 ? `${prefix}s0` : `${prefix}o${k - 1}`}][${prefix}c${k}]overlay=x='${n(w * 0.22 * level)}*(${jump(time, 11 + k, k + 5)}-0.5)*2*gt(${jump(time, 7, k + 9)},0.35)':y='${y}'[${k === 3 ? output : `${prefix}o${k}`}]`);
      }
      return lines;
    }
    case 'pixelate': { const cell = Math.max(2, (6 + 90 * level) * u); return one(`scale=${Math.max(2, Math.round(w / cell))}:${Math.max(2, Math.round(h / cell))}:flags=area,scale=${w}:${h}:flags=neighbor`); }
    case 'comic': return [
      `[${input}]split=2[${prefix}e0][${prefix}e1]`, `[${prefix}e1]edgedetect=high=0.16:low=0.07,negate,format=gbrp[${prefix}e2]`,
      `[${prefix}e0]format=gbrp,${e.colourFile ? `lut3d=file='${filterPath(e.colourFile)}':interp=tetrahedral` : COMIC_COLOURS},format=gbrp[${prefix}e3]`,
      `[${prefix}e3][${prefix}e2]blend=all_mode=multiply,format=yuv420p[${output}]`];
    case 'trails': return one(`lagfun=decay=${n(0.8 + 0.18 * level)}`);
    case 'mirror': return [`[${input}]crop=${even(w / 2)}:${h}:0:0,split=2[${prefix}m0][${prefix}m1]`, `[${prefix}m1]hflip[${prefix}m2]`, `[${prefix}m0][${prefix}m2]hstack=inputs=2,scale=${w}:${h},setsar=1[${output}]`];
    case 'blur': {
      // The strength of the blur itself moves: one command per frame while it changes, none while it rests.
      const sigma = v => n(Math.max(0.01, v * 60 * u)), at = amount.points, name = `gblur@${prefix}b`;
      if (at.length === 1) return one(`gblur=sigma=${sigma(at[0][1])}:steps=2`);
      const commands = [], step = Math.max(1 / fps, duration / 3000); let before = null;
      for (let t = 0; t <= duration; t += step) { const s = sigma(amount.value(t)); if (s !== before) commands.push(`${n(Math.max(0, t - 0.4 / fps))} ${name} sigma ${s}`); before = s; }
      return one(`sendcmd=c='${commands.join(';')}',${name}=sigma=${sigma(at[0][1])}:steps=2`);
    }
    case 'punch': return one(`zoompan=z='1+(${amount.expr('it')})':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s=${w}x${h}:fps=${fps},setsar=1`);
    case 'shake': {
      // The picture is a little larger as long as it shakes, so its edges never come into view.
      const wave = (a, b2, c) => `(0.6*sin(${a}*(it+${n(phase)}))+0.3*sin(${b2}*(it+${n(phase)})+1.3)+0.1*sin(${c}*(it+${n(phase)})+4))`;
      return one(`zoompan=z='1+0.1*(${amount.expr('it')})':x='(iw-iw/zoom)/2*(1+${wave(31.4, 53.1, 97)})':y='(ih-ih/zoom)/2*(1+${wave(37.7, 47.3, 83)})':d=1:s=${w}x${h}:fps=${fps},setsar=1`);
    }
    default: throw new Error(`No filter for effect ${e.type}.`);
  }
}

/** Grey picture (0–255) of a mask shape inside its own box: `X`,`Y` run over W×H. */
function shapeExpression(shape, feather, W, H) {
  const f = Math.max(0.004, feather), soft = v => `(255*(st(0,clip(${v},0,1))*ld(0)*(3-2*ld(0))))`;
  if (shape === 'ellipse') return soft(`(1-hypot((X+0.5-${W / 2})/${W / 2},(Y+0.5-${H / 2})/${H / 2}))/${n(f)}`);
  return soft(`min(min(X+0.5,${W}-X-0.5),min(Y+0.5,${H}-Y-0.5))/${n(Math.max(0.6, f * Math.min(W, H) / 2))}`);
}

/**
 * Where a mask is in this output: pieces { from, to, path:[[t, x, y, w, h]…] } in timeline seconds and fractions of the
 * frame. A box drawn on the widescreen monitor stays on the same part of the footage in every other shape.
 */
export function maskPieces(e, { clips, starts, base = 0, from: since, to: until, aspect, tracks, frameOf, refOf }) {
  const m = e.mask, out = [], same = Math.abs(aspect - 16 / 9) < 0.005;
  const box = m.shape === 'polygon' ? { x: 0, y: 0, w: 1, h: 1 } : m, boxAt = t => (m.keys ? maskBoxAt(m, t, e.ease) : box), track = m.track ? tracks.find(k => k.id === m.track) : null;
  // The moments a path is measured at: 12 per second while it moves, and just before a jump.
  const moments = (from, to, steps) => [...new Set([...Array.from({ length: steps + 1 }, (_, k) => from + (to - from) * k / steps), ...(m.keys ?? []).flatMap(k => (e.ease === 'hold' ? [k[0] - 0.002, k[0]] : [k[0]])).filter(t => t > from && t < to)])].sort((a, b) => a - b);
  const moving = (from, to) => Math.min(600, Math.max(2, Math.ceil((to - from) * 12)));
  if (m.keys && same) return [{ from: since, to: until, path: simplifyKeys(moments(since, until, moving(since, until)).map(t => { const b = boxAt(t); return [t, b.x, b.y, b.w, b.h]; }), 0.0012) }];
  if (!m.track && same) return [{ from: since, to: until, path: [[since, box.x, box.y, box.w, box.h]] }];
  // A side of a rectangle or gradient that lies on the edge of the monitor lies on the edge of every other shape too.
  const reach = (b, m) => {
    if (!['rect', 'linear'].includes(e.mask.shape)) return b;
    const x0 = m.x <= 0.001 ? Math.min(0, b.x) : b.x, y0 = m.y <= 0.001 && e.mask.shape === 'rect' ? Math.min(0, b.y) : b.y, x1 = m.x + m.w >= 0.999 ? Math.max(1, b.x + b.w) : b.x + b.w, y1 = m.y + m.h >= 0.999 ? Math.max(1, b.y + b.h) : b.y + b.h;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  clips.forEach((clip, i) => {
    const t0 = base + starts[i], from = Math.max(since, t0), to = Math.min(until, t0 + clip.duration), speed = clip.speed || 1;
    if (to - from <= 0.001 || (m.track && track?.sourceIndex !== clip.sourceIndex)) return;
    const steps = m.track || m.keys ? moving(from, to) : 8; let run = [];
    const flush = () => { if (run.length > 1) out.push({ from: run[0][0], to: run.at(-1)[0], path: simplifyKeys(run, 0.0012) }); run = []; };
    for (const t of moments(from, to, steps)) {
      const p = Math.max(0, Math.min(1, (t - t0) / clip.duration)), second = clip.start + (t - t0) * speed;
      const b = m.track ? trackedBox(m, track, clip, second, frameOf(clip, p)) : reach(mapBox(boxAt(t), refOf(clip, p), frameOf(clip, p)), boxAt(t));
      if (!b) { flush(); continue; }
      run.push([t, b.x, b.y, b.w, b.h]);
    }
    flush();
  });
  return out;
}

/** The stretches in which a layer does something: [[from, to]…] in seconds; short pauses between hits are kept in. */
export function activeSpans(points, a, b, { pause = 0.5, most = 12 } = {}) {
  if (points.length === 1) return points[0][1] > 0.002 ? [[a, b]] : [];
  const spans = [];
  for (let i = 1; i < points.length; i++) {
    const [t0, v0] = points[i - 1], [t1, v1] = points[i]; if (Math.max(v0, v1) <= 0.002) continue;
    const from = Math.max(a, t0), to = Math.min(b, t1); if (to <= from) continue;
    if (spans.length && from - spans.at(-1)[1] < pause) spans.at(-1)[1] = to; else spans.push([from, to]);
  }
  if (points[0][0] > a && points[0][1] > 0.002) { if (spans.length && spans[0][0] <= points[0][0] + pause) spans[0][0] = a; else spans.unshift([a, points[0][0]]); }
  if (points.at(-1)[0] < b && points.at(-1)[1] > 0.002) { if (spans.length && spans.at(-1)[1] >= points.at(-1)[0] - pause) spans.at(-1)[1] = b; else spans.push([points.at(-1)[0], b]); }
  while (spans.length > most) { // join the two that are closest
    let at = 1; for (let i = 2; i < spans.length; i++) if (spans[i][0] - spans[i - 1][1] < spans[at][0] - spans[at - 1][1]) at = i;
    spans[at - 1][1] = spans[at][1]; spans.splice(at, 1);
  }
  return spans;
}

/**
 * Filter lines for all effect layers on pad `input`; returns { lines, output }. Times of the layers are timeline
 * seconds; `offset` is the timeline second at which this graph starts (segments of a long edit). A layer only costs
 * time where it does something: the programme is cut around it, on whole frames, and put together again.
 */
export function effectLines(effects, { input, width, height, fps, duration, offset = 0, ...scene }) {
  const lines = [], total = Math.round(duration * fps); let current = input;
  effects.forEach((e, k) => {
    const a = Math.max(0, e.at - offset), b = Math.min(duration, e.end - offset); if (b - a <= 0.001) return;
    const points = amountPath(e), local = points.map(([t, v]) => [t - offset, v]), p = `fx${k}_`;
    const spans = activeSpans(local, a, b).map(([x, y]) => [Math.round(x * fps), Math.min(total, Math.round(y * fps))]).filter(([x, y]) => y > x);
    if (!spans.length) return;
    const level = Math.max(...points.map(q => q[1])), layer = (from, to, x, y, tag) => layerLines(e, { ...scene, input: from, output: to, width, height, fps, offset: offset + x / fps, duration: (y - x) / fps, points, level, p: `${p}${tag}` });
    if (spans.length === 1 && spans[0][0] <= 0 && spans[0][1] >= total) { lines.push(...layer(current, `${p}out`, 0, total, '')); current = `${p}out`; return; }
    const parts = []; let at = 0;
    for (const [x, y] of spans) { if (x > at) parts.push([at, x, false]); parts.push([x, y, true]); at = y; }
    if (at < total) parts.push([at, null, false]);
    lines.push(`[${current}]split=${parts.length}${parts.map((_, i) => `[${p}i${i}]`).join('')}`);
    parts.forEach(([x, y, on], i) => {
      lines.push(`[${p}i${i}]trim=start_frame=${x}${y === null ? '' : `:end_frame=${y}`},setpts=PTS-STARTPTS[${p}${on ? 't' : 'r'}${i}]`);
      if (on) lines.push(...layer(`${p}t${i}`, `${p}w${i}`, x, y, `${i}_`), `[${p}w${i}]format=yuv420p,setsar=1[${p}r${i}]`);
    });
    lines.push(`${parts.map((_, i) => `[${p}r${i}]`).join('')}concat=n=${parts.length}:v=1:a=0,setpts=N/(${fps}*TB)[${p}out]`);
    current = `${p}out`;
  });
  return { lines, output: current };
}

/** One layer over a whole stretch of `duration` seconds that starts at timeline second `offset`. */
function layerLines(e, { input, output, width, height, fps, duration, offset, points: timeline, level, p, base, clips, starts, tracks = [], frameOf, refOf, filterPath }) {
  const lines = [], aspect = width / height, points = timeline.map(([t, v]) => [t - offset, v]), steady = points.length === 1, mask = e.mask;
  const value = t => { if (t <= points[0][0]) return points[0][1]; const i = points.findIndex(q => q[0] > t); if (i < 0) return points.at(-1)[1]; const x = points[i - 1], y = points[i]; return x[1] + (y[1] - x[1]) * (t - x[0]) / (y[0] - x[0]); };
  // Only the part of the strength that falls in this stretch goes into the expressions.
  const near = [[0, value(0)], ...points.filter(q => q[0] > 0 && q[0] < duration), [duration, value(duration)]];
  const amount = { points: steady ? points : near, value, expr: name => pathExpression(steady ? points : near, name) };
  if (e.type === 'letterbox') {
    // Two black bars that slide: the strength is their height (1 = 16% of the frame, each).
    const bar = Math.max(2, Math.round(height * 0.16 * level / 2) * 2), shown = steady ? '1' : `(${amount.expr('t')})/${n(level)}`;
    return [`color=c=black:s=${width}x${bar}:r=${fps}:d=${n(duration + 1)},format=yuv420p,split=2[${p}b0][${p}b1]`,
      `[${input}][${p}b0]overlay=x=0:y='-h+h*(${shown})':eof_action=pass[${p}top]`, `[${p}top][${p}b1]overlay=x=0:y='H-h*(${shown})':eof_action=pass[${output}]`];
  }
  const make = (from, to) => layerFilter(e, { input: from, output: to, width, height, fps, duration, level, amount, phase: offset - (e.from ?? e.at), prefix: p, filterPath });
  // Blur and camera moves follow the strength themselves; the other filters are built for the strongest moment and mixed in.
  const moves = ['blur', 'punch', 'shake'].includes(e.type), full = Boolean(e.lutFile) || ['mirror', 'comic'].includes(e.type);
  const mixes = !moves && (!steady || (full && level < 0.999));
  if (!mask && !mixes) return make(input, output);
  lines.push(`[${input}]split=2[${p}dry][${p}in]`, ...make(`${p}in`, `${p}wet`));
  const greys = [], held = `loop=loop=-1:size=1:start=0,setpts=N/(${fps}*TB)`;
  if (mixes) {
    // The strength as a tiny grey picture that is stretched over the frame.
    const strength = (steady ? points : near).map(([t, v]) => [t, full ? v : v / level]), grey = steady ? Math.round(255 * strength[0][1]) : `'255*(${pathExpression(strength, 'T')})'`;
    lines.push(`color=c=black:s=16x16:r=${fps}:d=${n(steady ? 1 / fps : duration + 1)},format=gray,geq=lum=${grey},setparams=range=pc,scale=${width}:${height}:flags=neighbor${steady ? `,${held}` : ''}[${p}amt]`);
    greys.push(`${p}amt`);
  }
  let dry = `${p}dry`;
  if (mask) {
    const parts = [];
    if (mask.shape !== 'all') parts.push(shapeGrey(e, { p, width, height, fps, duration, offset, pieces: maskPieces(e, { clips, starts, base, from: offset, to: offset + duration, aspect, tracks, frameOf, refOf }), lines }));
    if (mask.color || mask.luma) {
      dry = `${p}base`;
      lines.push(`[${p}dry]split=${1 + Boolean(mask.color) + Boolean(mask.luma)}[${dry}]${mask.color ? `[${p}kc]` : ''}${mask.luma ? `[${p}kl]` : ''}`);
      if (mask.color) { lines.push(`[${p}kc]chromakey=color=0x${mask.color.slice(1)}:similarity=${n(mask.range)}:blend=${n(Math.max(0.02, mask.range * 0.6))},format=yuva420p,alphaextract,format=gray,negate,setparams=range=pc[${p}kcm]`); parts.push(`${p}kcm`); }
      if (mask.luma) {
        const [lo, hi] = mask.luma.map(v => 16 + v * 219), soft = 18;
        lines.push(`[${p}kl]extractplanes=y,lut=c0='255*clip((val-${n(mask.luma[0] > 0 ? lo : lo - 99)})/${soft},0,1)*clip((${n(mask.luma[1] < 1 ? hi : hi + 99)}-val)/${soft},0,1)',setparams=range=pc[${p}klm]`); parts.push(`${p}klm`);
      }
    }
    let grey = parts[0];
    parts.slice(1).forEach((x, i) => { lines.push(`[${x}][${grey}]blend=all_mode=multiply[${p}pm${i}]`); grey = `${p}pm${i}`; });
    if (mask.invert) { lines.push(`[${grey}]negate[${p}inv]`); grey = `${p}inv`; }
    greys.push(grey);
  }
  let grey = greys[0];
  if (greys.length > 1) { lines.push(`[${greys[0]}][${greys[1]}]blend=all_mode=multiply:shortest=1[${p}grey]`); grey = `${p}grey`; }
  lines.push(`[${p}wet]format=yuv420p[${p}wetf]`, `[${p}wetf][${grey}]alphamerge[${p}soft]`, `[${dry}][${p}soft]overlay=x=0:y=0:eof_action=pass[${output}]`);
  return lines;
}

/** Pushes the lines of a mask shape and returns the pad with its grey picture (full frame size). */
function shapeGrey(e, { p, width, height, fps, duration, offset, pieces, lines }) {
  const m = e.mask, pad = `${p}shape`;
  const scale = Math.min(1, 1280 / Math.max(width, height)), even = v => Math.max(2, Math.round(v / 2) * 2), W = even(width * scale), H = even(height * scale);
  const still = `r=${fps}:d=${n(1 / fps)}`, hold = `loop=loop=-1:size=1:start=0,setpts=N/(${fps}*TB)`, grow = `scale=${width}:${height}:flags=bicubic`;
  if (!pieces.length) { lines.push(`color=c=black:s=${width}x${height}:${still},format=gray,geq=lum=0,setparams=range=pc,${hold}[${pad}]`); return pad; }
  const full = piece => { // a gradient or polygon as a picture of the whole frame, for the box of this piece
    const mid = piece.path[Math.floor(piece.path.length / 2)], [, x, y, w, h] = mid;
    if (m.shape === 'linear') return `lum='255*(st(0,clip((${n((y + h) * H)}-Y-0.5)/${n(Math.max(1, h * H))},0,1))*ld(0)*(3-2*ld(0)))*gte(X+0.5,${n(x * W)})*lte(X+0.5,${n((x + w) * W)})'`;
    const q = m.points.map(([a, b]) => [n((x + a * w) * W), n((y + b * h) * H)]);
    const cross = q.map(([x1, y1], i) => { const [x2, y2] = q[(i + 1) % q.length]; return Math.abs(y2 - y1) < 0.01 ? null : `abs(gt(${y1},Y)-gt(${y2},Y))*lt(X,${n(x1 - y1 * (x2 - x1) / (y2 - y1))}+Y*${Number(((x2 - x1) / (y2 - y1)).toFixed(6))})`; }).filter(Boolean);
    return `lum='255*mod(${cross.join('+')},2)'${m.feather > 0.01 ? `,gblur=sigma=${n(m.feather * Math.min(W, H) * 0.12)}` : ''}`;
  };
  const whole = m.shape === 'linear' || m.shape === 'polygon';
  // One box that does not move: one picture, held.
  if (pieces.length === 1 && pieces[0].path.length <= 2 && pieces[0].path.every(q => q.slice(1).every((v, i) => Math.abs(v - pieces[0].path[0][i + 1]) < 0.0015)) && pieces[0].from <= offset + 0.05 && pieces[0].to >= offset + duration - 0.05) {
    const [, x, y, w, h] = pieces[0].path[0];
    if (whole) lines.push(`color=c=black:s=${W}x${H}:${still},format=gray,geq=${full(pieces[0])},setparams=range=pc,${grow},${hold}[${pad}]`);
    else {
      const bw = Math.max(2, w * W), bh = Math.max(2, h * H), ex = shapeExpression(m.shape, m.feather, n(bw), n(bh)).replaceAll('X', `(X-${n(x * W)})`).replaceAll('Y', `(Y-${n(y * H)})`);
      lines.push(`color=c=black:s=${W}x${H}:${still},format=gray,geq=lum='${ex}',setparams=range=pc,${grow},${hold}[${pad}]`);
    }
    return pad;
  }
  // A mask that moves: its picture is laid on black and moved, frame by frame.
  lines.push(`color=c=black:s=${W}x${H}:r=${fps}:d=${n(duration + 1)},format=gbrp[${p}cv0]`);
  let cv = `${p}cv0`, i = 0;
  for (const piece of pieces) for (const part of whole ? [piece] : bySize(piece.path)) {
    const path = whole ? part.path : part, a = path[0][0] - offset, b = path.at(-1)[0] - offset, on = `enable='gte(t,${n(a - 0.0005)})*lt(t,${n(b - 0.0005)})'`, tag = `${p}q${i}`;
    if (whole) { lines.push(`color=c=black:s=${W}x${H}:${still},format=gray,geq=${full(part)},setparams=range=pc,format=gbrp,${hold}[${tag}]`, `[${cv}][${tag}]overlay=x=0:y=0:format=gbrp:${on}[${p}cv${++i}]`); }
    else {
      const w = Math.min(W * 2, even(Math.max(...path.map(q => q[3])) * W)), h = Math.min(H * 2, even(Math.max(...path.map(q => q[4])) * H));
      const place = (at, size, k) => pathExpression(path.map(q => [q[0] - offset, (q[at] + q[at + 2] / 2) * size - k / 2]));
      lines.push(`color=c=black:s=${w}x${h}:${still},format=gray,geq=lum='${shapeExpression(m.shape, m.feather, w, h)}',setparams=range=pc,format=gbrp,${hold}[${tag}]`, `[${cv}][${tag}]overlay=x='${place(1, W, w)}':y='${place(2, H, h)}':format=gbrp:${on}[${p}cv${++i}]`);
    }
    cv = `${p}cv${i}`;
  }
  lines.push(`[${cv}]extractplanes=g,setparams=range=pc,${grow}[${pad}]`);
  return pad;
}
/** Parts of a path whose box changes at most 12% in size: each is drawn with one picture. */
function bySize(path, most = 90) {
  const out = []; let cur = [path[0]], lo = [path[0][3], path[0][4]], hi = [...lo];
  for (const q of path.slice(1)) {
    lo = [Math.min(lo[0], q[3]), Math.min(lo[1], q[4])]; hi = [Math.max(hi[0], q[3]), Math.max(hi[1], q[4])]; cur.push(q);
    if (hi[0] > lo[0] * 1.12 || hi[1] > lo[1] * 1.12 || cur.length >= most) { out.push(cur); cur = [q]; lo = [q[3], q[4]]; hi = [...lo]; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}
