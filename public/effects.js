// Effect layers and pro colour, shared by the engine and the browser monitor. Pure functions: no DOM, no filesystem.
//
// An effect layer works like an adjustment layer: it changes the picture under it for a range of time, as strong as
// `amount` says, only where its mask is. Without `clip` its times are TIMELINE seconds; with `clip` it belongs to that
// shot, its times are SOURCE seconds, and it moves along when the shot is moved, trimmed or slowed down.
import { EditError, LIMITS, layout, framingMap, cameraAt, interpolateKeys, clipDuration } from './edit-ops.js';

export const MAX_EFFECTS = 60;
export const MAX_EFFECT_KEYS = 200;
/** `mix`: the finished effect fades in over the picture. `live`: its own setting moves from moment to moment. */
export const EFFECTS = Object.freeze({
  grade: { name: 'Colour grade', group: 'colour', amount: 1, about: 'settings:{…} — the pro colour settings on a range, a mask or both' },
  bw: { name: 'Black and white', group: 'colour', amount: 1, about: 'neutral black and white' },
  duotone: { name: 'Duotone', group: 'colour', amount: 1, about: 'dark tones become color, light tones color2' },
  invert: { name: 'Invert', group: 'colour', amount: 1, about: 'negative' },
  posterize: { name: 'Posterize', group: 'colour', amount: 1, about: 'a few flat tones per colour' },
  fill: { name: 'Colour flash', group: 'colour', amount: 0.8, about: 'a flat color over the picture: flashes, dips, tinted areas' },
  blur: { name: 'Blur', group: 'focus', amount: 0.4, live: true, about: 'soft focus; keys pull focus' },
  sharpen: { name: 'Sharpen', group: 'focus', amount: 0.5, about: 'more detail' },
  glow: { name: 'Glow', group: 'light', amount: 0.5, about: 'light parts bloom' },
  vignette: { name: 'Vignette', group: 'light', amount: 0.5, about: 'darker corners' },
  grain: { name: 'Film grain', group: 'texture', amount: 0.35, about: 'moving grain' },
  vhs: { name: 'VHS', group: 'texture', amount: 0.7, about: 'tape: colour smear, scan lines, noise' },
  rgb: { name: 'RGB split', group: 'glitch', amount: 0.4, about: 'red and blue pulled apart' },
  glitch: { name: 'Glitch', group: 'glitch', amount: 0.6, about: 'jumping slices and split colours' },
  pixelate: { name: 'Pixelate', group: 'glitch', amount: 0.4, about: 'large blocks (to hide something use studio_redact)' },
  comic: { name: 'Comic', group: 'texture', amount: 1, about: 'drawn edges over flat colour' },
  trails: { name: 'Light trails', group: 'motion', amount: 0.6, about: 'movement leaves a trace' },
  shake: { name: 'Camera shake', group: 'motion', amount: 0.4, live: true, frame: true, about: 'handheld or impact shake' },
  punch: { name: 'Punch zoom', group: 'motion', amount: 0.3, live: true, frame: true, about: 'zooms to 1 + amount; keys make a hit' },
  mirror: { name: 'Mirror', group: 'motion', amount: 1, about: 'the left half mirrored to the right' },
  letterbox: { name: 'Cinema bars', group: 'light', amount: 0.5, live: true, frame: true, about: 'black bars; amount = height, keys slide them in' },
});
export const MASK_SHAPES = Object.freeze({ ellipse: 'Ellipse', rect: 'Rectangle', linear: 'Gradient (full at the top edge of the box, gone at the bottom edge)', polygon: 'Polygon (points)', all: 'Whole picture (with color or luma)' });
export const EASES = Object.freeze(['smooth', 'linear', 'hold']);

const r3 = n => Math.round(n * 1000) / 1000, r4 = n => Math.round(n * 10000) / 10000;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const HEX = /^#[0-9a-f]{6}$/;
const fail = (message, code = 'INVALID_EFFECT') => { throw new EditError(message, code); };
function numberIn(value, a, b, name, code) {
  const n = typeof value === 'number' ? value : value === null || value === '' || typeof value === 'boolean' ? NaN : Number(value);
  if (!Number.isFinite(n) || n < a || n > b) fail(`${name} must be a number from ${a} to ${b}.`, code);
  return r4(n);
}
function hex(value, name, code) {
  const v = String(value ?? '').trim().toLowerCase();
  if (!HEX.test(v)) fail(`${name} must be a #rrggbb colour.`, code);
  return v;
}
const rgbOf = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

// ------------------------------------------------------------------------------------------------- pro colour

/** Sliders of the pro colour settings: 0 = no change. */
export const GRADE_SLIDERS = Object.freeze({
  exposure: { min: -2, max: 2, name: 'Exposure (stops)' }, contrast: { min: -1, max: 1, name: 'Contrast' },
  highlights: { min: -1, max: 1, name: 'Highlights' }, shadows: { min: -1, max: 1, name: 'Shadows' },
  whites: { min: -1, max: 1, name: 'Whites' }, blacks: { min: -1, max: 1, name: 'Blacks' },
  temperature: { min: -1, max: 1, name: 'Temperature' }, tint: { min: -1, max: 1, name: 'Tint (green to magenta)' },
  saturation: { min: -1, max: 1, name: 'Saturation' }, vibrance: { min: -1, max: 1, name: 'Vibrance' }, hue: { min: -180, max: 180, name: 'Hue (degrees)' },
});
/** Colour families for selective colour: hue in degrees, and how far each family reaches. */
export const COLOR_FAMILIES = Object.freeze({ red: [0, 28], orange: [30, 22], yellow: [58, 24], green: [115, 42], aqua: [180, 32], blue: [225, 36], purple: [275, 30], magenta: [318, 28] });
export const CURVES = Object.freeze(['curve', 'red', 'green', 'blue']);
export const WHEELS = Object.freeze(['shadows', 'mids', 'highlights']);

/** Pro colour settings, checked; only what differs from "no change" is kept. Returns null for no change at all. */
export function normalizeGrade(value, name = 'grade') {
  if (value === null || value === undefined || value === '') return null;
  const code = 'INVALID_GRADE';
  if (typeof value !== 'object' || Array.isArray(value)) fail(`${name}: give an object with colour settings.`, code);
  const out = {}, known = [...Object.keys(GRADE_SLIDERS), 'curves', 'colors', 'wheels'];
  for (const key of Object.keys(value)) if (!known.includes(key)) fail(`${name}: unknown setting "${key.slice(0, 40)}". Use ${known.join(', ')}.`, code);
  for (const [key, s] of Object.entries(GRADE_SLIDERS)) if (value[key] !== undefined) { const v = numberIn(value[key], s.min, s.max, `${name}.${key}`, code); if (v) out[key] = v; }
  if (value.curves !== undefined && value.curves !== null) {
    if (typeof value.curves !== 'object' || Array.isArray(value.curves)) fail(`${name}.curves: give {${CURVES.map(c => `${c}:[[in, out], …]`).join(', ')}}.`, code);
    const curves = {};
    for (const key of Object.keys(value.curves)) {
      if (!CURVES.includes(key)) fail(`${name}.curves: use ${CURVES.join(', ')} ("curve" is all three colours together).`, code);
      const rows = value.curves[key]; if (rows === null) continue;
      if (!Array.isArray(rows) || rows.length > 16) fail(`${name}.curves.${key}: 2 to 16 points [in, out].`, code);
      if (!rows.length) continue;
      if (rows.length < 2) fail(`${name}.curves.${key}: 2 to 16 points [in, out].`, code);
      const points = rows.map(p => { if (!Array.isArray(p) || p.length !== 2) fail(`${name}.curves.${key}: a point is [in 0–1, out 0–1].`, code); return [numberIn(p[0], 0, 1, `${name}.curves.${key} in`, code), numberIn(p[1], 0, 1, `${name}.curves.${key} out`, code)]; }).sort((a, b) => a[0] - b[0]);
      if (points.some((p, i) => i && p[0] - points[i - 1][0] < 0.005)) fail(`${name}.curves.${key}: two points have the same input.`, code);
      if (points.some(p => Math.abs(p[0] - p[1]) > 0.0005) || points[0][0] > 0 || points.at(-1)[0] < 1) curves[key] = points;
    }
    if (Object.keys(curves).length) out.curves = curves;
  }
  if (value.colors !== undefined && value.colors !== null) {
    if (typeof value.colors !== 'object' || Array.isArray(value.colors)) fail(`${name}.colors: give {<family>:{hue, saturation, light}}.`, code);
    const colors = {};
    for (const [key, row] of Object.entries(value.colors)) {
      const family = key === 'skin' ? 'orange' : key;
      if (!COLOR_FAMILIES[family]) fail(`${name}.colors: use ${Object.keys(COLOR_FAMILIES).join(', ')} or skin.`, code);
      if (!row || typeof row !== 'object') fail(`${name}.colors.${key}: give {hue, saturation, light}.`, code);
      const one = {};
      for (const [k, v] of Object.entries(row)) { if (!['hue', 'saturation', 'light'].includes(k)) fail(`${name}.colors.${key}: use hue, saturation and light (−1 to 1).`, code); const n = numberIn(v, -1, 1, `${name}.colors.${key}.${k}`, code); if (n) one[k] = n; }
      if (Object.keys(one).length) colors[family] = { ...colors[family], ...one };
    }
    if (Object.keys(colors).length) out.colors = colors;
  }
  if (value.wheels !== undefined && value.wheels !== null) {
    if (typeof value.wheels !== 'object' || Array.isArray(value.wheels)) fail(`${name}.wheels: give {shadows, mids, highlights, strength}.`, code);
    const wheels = {};
    for (const [k, v] of Object.entries(value.wheels)) {
      if (k === 'strength') continue;
      if (!WHEELS.includes(k)) fail(`${name}.wheels: use shadows, mids, highlights (#rrggbb) and strength.`, code);
      if (v !== null && v !== '') wheels[k] = hex(v, `${name}.wheels.${k}`, code);
    }
    const strength = value.wheels.strength === undefined ? 0.4 : numberIn(value.wheels.strength, 0, 1, `${name}.wheels.strength`, code);
    if (Object.keys(wheels).length && strength > 0) out.wheels = { ...wheels, strength };
  }
  return Object.keys(out).length ? out : null;
}

/** A smooth curve through the points that never overshoots (monotone cubic), flat outside them. */
export function curveFunction(points) {
  const n = points.length, x = points.map(p => p[0]), y = points.map(p => p[1]), d = [], m = new Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d.push((y[i + 1] - y[i]) / (x[i + 1] - x[i]));
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return v => {
    if (v <= x[0]) return y[0];
    if (v >= x[n - 1]) return y[n - 1];
    let i = 0; while (v > x[i + 1]) i++;
    const h = x[i + 1] - x[i], t = (v - x[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
const luma = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const S = v => (v < 0.5 ? 2 * v * v : 1 - 2 * (1 - v) * (1 - v));
/** Turn a colour around the grey axis by `a` radians, keeping its lightness. */
function turn(r, g, b, a) {
  const y = luma(r, g, b), c = Math.cos(a), s = Math.sin(a), u = b - y, v = r - y;
  // hue rotation in the (B−Y, R−Y) plane, scaled so both axes weigh the same
  const ku = 0.5 / (1 - 0.0722), kv = 0.5 / (1 - 0.2126), U = u * ku, V = v * kv, U2 = U * c - V * s, V2 = U * s + V * c;
  const R = y + V2 / kv, B = y + U2 / ku;
  return [R, (y - 0.2126 * R - 0.0722 * B) / 0.7152, B];
}
function hueOf(r, g, b) {
  const hi = Math.max(r, g, b), lo = Math.min(r, g, b), c = hi - lo; if (c < 1e-6) return [0, 0];
  const h = hi === r ? ((g - b) / c + 6) % 6 : hi === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return [h * 60, c / Math.max(hi, 1e-6)];
}
/**
 * The pro colour settings as one function (r, g, b) → [r, g, b], all 0–1. The renders use it as a 33-point LUT and
 * the monitor of the editor uses the same numbers, so what you see is what is rendered.
 */
export function gradeFunction(settings) {
  const g = settings ?? {}, curves = Object.fromEntries(Object.entries(g.curves ?? {}).map(([k, p]) => [k, curveFunction(p)]));
  const ev = 2 ** ((g.exposure ?? 0) / 2.2), T = g.temperature ?? 0, G = g.tint ?? 0;
  let gain = [1 + 0.2 * T + 0.06 * G, 1 - 0.12 * G, 1 - 0.2 * T + 0.06 * G]; const w = luma(...gain); gain = gain.map(v => v / w);
  const contrast = g.contrast ?? 0, hi = g.highlights ?? 0, sh = g.shadows ?? 0, wh = g.whites ?? 0, bl = g.blacks ?? 0;
  // Brighter: real stops up to the bright tones, which roll off to white and are not clipped.
  const roll = 1 - Math.exp((0.7 - ev) / 0.3), tone = v => {
    v = clamp(v);
    if (ev !== 1) { v *= ev; if (ev > 1 && v > 0.7) v = 0.7 + 0.3 * (1 - Math.exp((0.7 - v) / 0.3)) / roll; }
    if (contrast > 0) v += contrast * 0.7 * (S(v) - v); else if (contrast < 0) v += -contrast * 0.55 * (0.5 - v);
    if (sh) v = v ** (1 - 0.55 * sh * (1 - v) ** 2);
    if (hi) v = 1 - (1 - v) ** (1 + 0.6 * hi * v * v);
    if (wh) v *= 1 + 0.22 * wh * v * v;
    if (bl) v += 0.16 * bl * (1 - v) ** 4;
    v = clamp(v);
    return curves.curve ? curves.curve(v) : v;
  };
  const sat = 1 + (g.saturation ?? 0), vib = g.vibrance ?? 0, hueTurn = (g.hue ?? 0) * Math.PI / 180, colors = Object.entries(g.colors ?? {});
  const wheels = g.wheels ? WHEELS.filter(k => g.wheels[k]).map(k => { const c = rgbOf(g.wheels[k]), y = luma(...c); return [k, c.map(v => (v - y) * g.wheels.strength)]; }) : [];
  return (r, gr, b) => {
    r = tone(r * gain[0]); gr = tone(gr * gain[1]); b = tone(b * gain[2]);
    if (curves.red) r = curves.red(r); if (curves.green) gr = curves.green(gr); if (curves.blue) b = curves.blue(b);
    if (hueTurn) [r, gr, b] = turn(r, gr, b, hueTurn);
    if (colors.length) {
      const [h, s] = hueOf(r, gr, b), power = Math.min(1, s * 2.5);
      let dh = 0, ds = 0, dl = 0;
      for (const [family, c] of colors) {
        const [at, reach] = COLOR_FAMILIES[family], away = Math.abs(((h - at + 540) % 360) - 180), k = S(clamp((1.6 - away / reach) / 1.1)) * power;
        dh += (c.hue ?? 0) * k; ds += (c.saturation ?? 0) * k; dl += (c.light ?? 0) * k;
      }
      if (dh) [r, gr, b] = turn(r, gr, b, dh * Math.PI / 4);
      if (ds || dl) { const y = luma(r, gr, b), k = Math.max(0, 1 + ds), l = dl * 0.3 * (dl > 0 ? 1 - y : y) * 1.6; r = y + (r - y) * k + l; gr = y + (gr - y) * k + l; b = y + (b - y) * k + l; }
    }
    if (sat !== 1 || vib) {
      const y = luma(r, gr, b), s = Math.max(r, gr, b) - Math.min(r, gr, b), k = Math.max(0, sat * (1 + vib * (vib > 0 ? (1 - s) ** 2 : 0.8)));
      r = y + (r - y) * k; gr = y + (gr - y) * k; b = y + (b - y) * k;
    }
    for (const [zone, c] of wheels) { const y = clamp(luma(r, gr, b)), k = zone === 'shadows' ? (1 - y) ** 2 : zone === 'highlights' ? y * y : 4 * y * (1 - y) * 0.8; r += c[0] * k; gr += c[1] * k; b += c[2] * k; }
    return [clamp(r), clamp(gr), clamp(b)];
  };
}
/** Colour effects as a function of one colour; null for an effect that is more than colour. */
export function colorFunction(effect) {
  if (effect.type === 'grade') return gradeFunction(effect.settings);
  if (effect.type === 'bw') return (r, g, b) => { const y = luma(r, g, b); return [y, y, y]; };
  if (effect.type === 'invert') return (r, g, b) => [1 - r, 1 - g, 1 - b];
  if (effect.type === 'posterize') return (r, g, b) => [r, g, b].map(v => Math.min(4, Math.floor(v * 5)) / 4);
  if (effect.type === 'fill') { const c = rgbOf(effect.color ?? '#ffffff'); return () => c; }
  if (effect.type === 'duotone') { const a = rgbOf(effect.color ?? '#1b1464'), z = rgbOf(effect.color2 ?? '#ffd166'); return (r, g, b) => { const y = luma(r, g, b); return a.map((v, i) => v + (z[i] - v) * y); }; }
  return null;
}
/** A colour function as LUT values: red fastest, then green, then blue (the order of a .cube file). */
export function lutTable(fn, size = 33) {
  const out = new Float32Array(size ** 3 * 3); let i = 0;
  for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) { const c = fn(r / (size - 1), g / (size - 1), b / (size - 1)); out[i++] = c[0]; out[i++] = c[1]; out[i++] = c[2]; }
  return out;
}
export function cubeFile(fn, title = 'AI Edit Studio grade', size = 33) {
  const t = lutTable(fn, size), rows = [`TITLE "${String(title).replace(/[^\w .,()-]/g, '').slice(0, 60)}"`, `LUT_3D_SIZE ${size}`, 'DOMAIN_MIN 0 0 0', 'DOMAIN_MAX 1 1 1'];
  for (let i = 0; i < t.length; i += 3) rows.push(`${t[i].toFixed(5)} ${t[i + 1].toFixed(5)} ${t[i + 2].toFixed(5)}`);
  return `${rows.join('\n')}\n`;
}

// ------------------------------------------------------------------------------------------------- effect layers

function normalizeMask(m, name, least = -LIMITS.editSeconds, most = LIMITS.sourceSeconds) {
  if (m === null || m === undefined || m === '') return null;
  if (typeof m !== 'object' || Array.isArray(m)) fail(`${name}: mask is an object {shape, x, y, w, h, feather, invert}.`);
  const unknown = Object.keys(m).find(k => !['shape', 'x', 'y', 'w', 'h', 'feather', 'invert', 'points', 'track', 'keys', 'color', 'range', 'luma'].includes(k));
  if (unknown) fail(`${name}: unknown mask field "${unknown.slice(0, 30)}".`);
  const track = m.track === undefined || m.track === null || m.track === '' ? null : String(m.track);
  if (track && !/^[a-z0-9]{1,24}$/.test(track)) fail(`${name}: mask.track is the id of a track from studio_track_subject.`);
  const keyed = (m.color !== undefined && m.color !== null && m.color !== '') || Array.isArray(m.luma);
  const shape = m.shape ?? (track ? 'ellipse' : Array.isArray(m.points) ? 'polygon' : keyed && m.x === undefined ? 'all' : 'ellipse');
  if (!MASK_SHAPES[shape]) fail(`${name}: mask.shape must be ${Object.keys(MASK_SHAPES).join(', ')}.`);
  if (track && !['ellipse', 'rect'].includes(shape)) fail(`${name}: a mask that follows a track is an ellipse or a rect.`);
  if (shape === 'all' && !keyed) fail(`${name}: mask.shape "all" needs color or luma; leave the mask out for the whole picture.`);
  const out = { shape, feather: m.feather === undefined ? 0.3 : numberIn(m.feather, 0, 1, `${name}: mask.feather`) };
  if (shape === 'polygon') {
    if (!Array.isArray(m.points) || m.points.length < 3 || m.points.length > 40) fail(`${name}: a polygon mask needs 3 to 40 points [x, y].`);
    out.points = m.points.map(p => { if (!Array.isArray(p) || p.length !== 2) fail(`${name}: a mask point is [x, y] in fractions of the frame.`); return [numberIn(p[0], 0, 1, `${name}: mask point x`), numberIn(p[1], 0, 1, `${name}: mask point y`)]; });
  } else if (track) { out.track = track; out.w = m.w === undefined ? 1.4 : numberIn(m.w, 0.5, 6, `${name}: mask.w (times the tracked box)`); out.h = m.h === undefined ? out.w : numberIn(m.h, 0.5, 6, `${name}: mask.h (times the tracked box)`); }
  else if (Array.isArray(m.keys) && m.keys.length) {
    if (!['ellipse', 'rect'].includes(shape)) fail(`${name}: a mask with keys is an ellipse or a rect.`);
    if (m.keys.length > 100) fail(`${name}: at most 100 mask keys.`);
    out.keys = m.keys.map(k => {
      if (!Array.isArray(k) || (k.length !== 3 && k.length !== 5)) fail(`${name}: a mask key is [second, x, y, w, h], in the same seconds as at and end.`);
      const w = numberIn(k[3] ?? m.w ?? 0.5, 0.01, 2, `${name}: mask key w`), h = numberIn(k[4] ?? m.h ?? 0.5, 0.01, 2, `${name}: mask key h`);
      return [r3(numberIn(k[0], least, most, `${name}: mask key second`)), r4(numberIn(k[1], -1, 1, `${name}: mask key x`)), r4(numberIn(k[2], -1, 1, `${name}: mask key y`)), r4(w), r4(h)];
    }).sort((a, b) => a[0] - b[0]);
    if (out.keys.some((k, i) => i && k[0] - out.keys[i - 1][0] < 0.005)) fail(`${name}: two mask keys are at the same moment.`);
    [out.x, out.y, out.w, out.h] = out.keys[0].slice(1);
  } else if (shape !== 'all') {
    out.w = m.w === undefined ? (shape === 'linear' ? 1 : 0.5) : numberIn(m.w, 0.01, 2, `${name}: mask.w`); out.h = m.h === undefined ? 0.5 : numberIn(m.h, 0.01, 2, `${name}: mask.h`);
    out.x = m.x === undefined ? r4((1 - out.w) / 2) : numberIn(m.x, -1, 1, `${name}: mask.x`); out.y = m.y === undefined ? (shape === 'linear' ? 0 : r4((1 - out.h) / 2)) : numberIn(m.y, -1, 1, `${name}: mask.y`);
  }
  if (Array.isArray(m.keys) && m.keys.length && !out.keys) fail(`${name}: mask keys need shape ellipse or rect, without a track.`);
  if (m.color !== undefined && m.color !== null && m.color !== '') { out.color = m.color === 'skin' ? '#c68863' : hex(m.color, `${name}: mask.color`); out.range = m.range === undefined ? 0.15 : numberIn(m.range, 0.01, 0.6, `${name}: mask.range`); }
  if (m.luma !== undefined && m.luma !== null) {
    if (!Array.isArray(m.luma) || m.luma.length !== 2) fail(`${name}: mask.luma is [darkest, lightest], 0–1.`);
    out.luma = [numberIn(m.luma[0], 0, 1, `${name}: mask.luma`), numberIn(m.luma[1], 0, 1, `${name}: mask.luma`)];
    if (out.luma[1] - out.luma[0] < 0.02) fail(`${name}: mask.luma: the lightest value must be above the darkest.`);
  }
  if (m.invert !== undefined && typeof m.invert !== 'boolean') fail(`${name}: mask.invert is true or false.`);
  if (m.invert) out.invert = true;
  return out;
}
let counter = 0;
export const newEffectId = () => { counter = (counter + 1) % 1296; return `f${Date.now().toString(36).slice(-4)}${counter.toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 4)}`; };
export function normalizeEffect(value, index = 0) {
  const name = `Effect ${index + 1}`, e = value ?? {};
  if (typeof e !== 'object' || Array.isArray(e)) fail(`${name}: give an object with a type.`);
  if (!Object.hasOwn(EFFECTS, String(e.type))) fail(`${name}: type must be ${Object.keys(EFFECTS).join(', ')}.`);
  const kind = EFFECTS[e.type], anchored = e.clip !== undefined && e.clip !== null && e.clip !== '', most = anchored ? LIMITS.sourceSeconds : LIMITS.editSeconds;
  // A layer of the edit may have begun before second 0: that is how a rendered range keeps a fade or a key path that was under way.
  const least = anchored ? 0 : -most;
  if (anchored && !/^[a-z0-9]{1,24}$/.test(String(e.clip))) fail(`${name}: clip is the id of a shot.`);
  const unknown = Object.keys(e).find(k => !['id', 'type', 'clip', 'at', 'end', 'amount', 'keys', 'ease', 'fadeIn', 'fadeOut', 'mask', 'settings', 'color', 'color2', 'label', 'off'].includes(k));
  if (unknown) fail(`${name}: unknown field "${unknown.slice(0, 30)}".`);
  const id = e.id === undefined || e.id === '' ? newEffectId() : String(e.id);
  if (!/^[a-z0-9]{1,24}$/.test(id)) fail(`${name}: id may hold a–z and 0–9 (24 at most).`);
  const out = { id, type: e.type };
  if (anchored) out.clip = String(e.clip);
  if (e.at !== undefined && e.at !== null) out.at = r3(numberIn(e.at, least, most, `${name}: at`)); else if (!anchored) out.at = 0;
  if (e.end !== undefined && e.end !== null) out.end = r3(numberIn(e.end, 0, most, `${name}: end`));
  if (out.end !== undefined && out.end - (out.at ?? 0) < 0.03) fail(`${name}: end must be after at.`);
  if (e.keys !== undefined && e.keys !== null && !(Array.isArray(e.keys) && !e.keys.length)) {
    if (!Array.isArray(e.keys) || e.keys.length > MAX_EFFECT_KEYS) fail(`${name}: 1 to ${MAX_EFFECT_KEYS} keys [second, amount].`);
    out.keys = e.keys.map(k => { if (!Array.isArray(k) || k.length !== 2) fail(`${name}: a key is [second, amount 0–1], in the same seconds as at and end.`); return [r3(numberIn(k[0], least, most, `${name}: key second`)), numberIn(k[1], 0, 1, `${name}: key amount`)]; }).sort((a, b) => a[0] - b[0]);
    if (out.keys.some((k, i) => i && k[0] - out.keys[i - 1][0] < 0.005)) fail(`${name}: two keys are at the same moment.`);
  } else out.amount = e.amount === undefined || e.amount === null ? kind.amount : numberIn(e.amount, 0, 1, `${name}: amount`);
  for (const k of ['fadeIn', 'fadeOut']) if (e[k]) out[k] = r3(numberIn(e[k], 0, 30, `${name}: ${k}`));
  if (e.type === 'grade') { try { out.settings = normalizeGrade(e.settings, 'settings') ?? {}; } catch (x) { fail(`${name}: ${x.message}`); } }
  else if (e.settings && Object.keys(e.settings).length) fail(`${name}: settings are for type grade.`);
  if (['fill', 'duotone'].includes(e.type)) { out.color = hex(e.color ?? (e.type === 'fill' ? '#ffffff' : '#1b1464'), `${name}: color`); if (e.type === 'duotone') out.color2 = hex(e.color2 ?? '#ffd166', `${name}: color2`); }
  const mask = normalizeMask(e.mask, name, least, most);
  if (mask) { if (kind.frame) fail(`${name}: ${e.type} moves the whole frame and takes no mask.`); out.mask = mask; }
  if (out.keys || mask?.keys) {
    const ease = e.ease ?? 'smooth'; if (!EASES.includes(ease)) fail(`${name}: ease must be ${EASES.join(', ')}.`);
    if (ease !== 'smooth') out.ease = ease;
  }
  const label = String(e.label ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 60); if (label) out.label = label;
  if (e.off !== undefined && typeof e.off !== 'boolean') fail(`${name}: off is true or false.`);
  if (e.off) out.off = true;
  return out;
}
/** Effect layers in the order they are applied: the first one is closest to the picture. */
export function normalizeEffects(rows = []) {
  if (!Array.isArray(rows) || rows.length > MAX_EFFECTS) fail(`At most ${MAX_EFFECTS} effects.`);
  const out = rows.map(normalizeEffect), seen = new Set();
  out.forEach((e, i) => { if (seen.has(e.id)) fail(`Effect ${i + 1}: the id ${e.id} is used twice.`); seen.add(e.id); });
  return out;
}

/** The box of a drawn mask at second t (same clock as its keys): it moves from key to key with the ease of the layer. */
export function maskBoxAt(mask, t, ease = 'smooth') {
  const k = mask.keys; if (!k?.length) return { x: mask.x, y: mask.y, w: mask.w, h: mask.h };
  const box = q => ({ x: q[1], y: q[2], w: q[3], h: q[4] }), i = k.findIndex(q => q[0] > t);
  if (i === 0) return box(k[0]); if (i < 0) return box(k.at(-1));
  const a = k[i - 1], b = k[i], p = (t - a[0]) / (b[0] - a[0]), f = ease === 'hold' ? 0 : ease === 'linear' ? p : p * p * (3 - 2 * p);
  return box(a.map((v, j) => v + (b[j] - v) * f));
}
/** The strength of a resolved effect (timeline seconds) at timeline second t. */
export function amountAt(e, t) {
  if (t < e.at - 1e-6 || t > e.end + 1e-6) return 0;
  let v = e.amount ?? 0;
  if (e.keys?.length) {
    const k = e.keys, i = k.findIndex(p => p[0] > t);
    if (i === 0) v = k[0][1]; else if (i < 0) v = k.at(-1)[1];
    else { const a = k[i - 1], b = k[i], p = (t - a[0]) / (b[0] - a[0]); v = e.ease === 'hold' ? a[1] : a[1] + (b[1] - a[1]) * (e.ease === 'linear' ? p : p * p * (3 - 2 * p)); }
  }
  // A fade belongs to the start and end of the effect itself (from, to), not to the place where a trim or a range cut it off.
  const from = e.from ?? e.at, to = e.to ?? e.end;
  if (e.fadeIn && t < from + e.fadeIn) v *= Math.max(0, t - from) / e.fadeIn;
  if (e.fadeOut && t > to - e.fadeOut) v *= Math.max(0, to - t) / e.fadeOut;
  return clamp(v);
}
/** The strength as straight lines for a renderer: [[t, amount]…] from at to end; one point when it never changes. */
export function amountPath(e) {
  const times = new Set([e.at, e.end]), add = (a, b, n) => { for (let i = 0; i <= n; i++) times.add(a + (b - a) * i / n); };
  const from = e.from ?? e.at, to = e.to ?? e.end;
  if (e.fadeIn) add(from, from + e.fadeIn, 4);
  if (e.fadeOut) add(to - e.fadeOut, to, 4);
  (e.keys ?? []).forEach((k, i) => { times.add(k[0]); const n = e.keys[i + 1]; if (!n) return; if (e.ease === 'hold') times.add(n[0] - 0.002); else if (e.ease !== 'linear' && n[1] !== k[1]) add(k[0], n[0], 8); });
  const path = [...times].filter(t => t >= e.at - 1e-9 && t <= e.end + 1e-9).sort((a, b) => a - b).filter((t, i, all) => !i || t - all[i - 1] > 1e-4).map(t => [t, r4(amountAt(e, t))]);
  const thin = path.filter((p, i) => !i || i === path.length - 1 || Math.abs(p[1] - (path[i - 1][1] + (path[i + 1][1] - path[i - 1][1]) * (p[0] - path[i - 1][0]) / (path[i + 1][0] - path[i - 1][0]))) > 1e-4);
  return thin.every(p => p[1] === thin[0][1]) ? [thin[0]] : thin;
}
/**
 * Effect layers with timeline times: a layer that belongs to a shot is placed where that shot is now (within the part
 * of the shot that is on screen by itself or in its transition). Layers without a moment on screen are left out.
 */
export function resolveEffects(effects = [], clips = []) {
  if (!effects.length || !clips.length) return [];
  const rows = layout(clips), total = rows.at(-1).timelineEnd, out = [];
  effects.forEach((e, index) => {
    if (e.off) return;
    if (!e.clip) { const from = e.at ?? 0, to = e.end ?? total, at = Math.min(Math.max(0, from), total), end = Math.min(to, total); if (end - at > 0.02) out.push({ ...e, index, at, end, ...(from < at ? { from } : {}), ...(to > end ? { to } : {}) }); return; }
    const r = rows.find(x => x.id === e.clip); if (!r) return;
    const speed = r.speed || 1, place = s => r.timelineStart + (s - r.start) / speed;
    const at = Math.max(r.visibleStart, place(e.at ?? r.start)), end = Math.min(r.visibleEnd, place(e.end ?? r.end));
    if (end - at <= 0.02) return;
    const from = place(e.at ?? r.start), to = place(e.end ?? r.end);
    const row = { ...e, index, at, end, ...(from < at ? { from } : {}), ...(to > end ? { to } : {}), ...(e.keys ? { keys: e.keys.map(([s, v]) => [place(s), v]) } : {}), ...(e.mask?.keys ? { mask: { ...e.mask, keys: e.mask.keys.map(k => [place(k[0]), ...k.slice(1)]) } } : {}) };
    for (const k of ['fadeIn', 'fadeOut']) if (e[k]) row[k] = e[k] / speed;
    out.push(row);
  });
  return out;
}
/** Effects active at timeline second t, with their strength. */
export function effectsAt(resolved, t) {
  return resolved.filter(e => t >= e.at - 1e-6 && t < e.end - 1e-6).map(e => ({ effect: e, amount: amountAt(e, t) })).filter(x => x.amount > 0.002);
}

/** How the shot fills a frame of aspect `out` at a source second: maps source fractions to frame fractions. */
export const shotFraming = (clip, second, srcAspect, out, cover = false) => framingMap(srcAspect, out, clip.framing === 'fill' ? { cover: true, ...cameraAt(clip, second) } : { cover });
/**
 * A mask box drawn on the widescreen monitor, in a frame of another shape: it stays on the same part of the footage.
 * ref and out are framing maps of the same moment (see framingMap).
 */
export function mapBox(box, ref, out) {
  const u = v => (v - ref.bx) / ref.kx, w = v => (v - ref.by) / ref.ky, x0 = out.kx * u(box.x) + out.bx, y0 = out.ky * w(box.y) + out.by;
  return { x: x0, y: y0, w: out.kx * box.w / ref.kx, h: out.ky * box.h / ref.ky };
}
/** The box of a mask that follows a track at a source second, in fractions of the frame; null outside the track. */
export function trackedBox(mask, track, clip, second, map) {
  if (!track || track.sourceIndex !== clip.sourceIndex || second < track.keys[0][0] - 0.1 || second > track.keys.at(-1)[0] + 0.1) return null;
  const [, x, y, w, h] = interpolateKeys(track.keys, second), W = w * mask.w, H = h * mask.h, X = x + w / 2 - W / 2, Y = y + h / 2 - H / 2, left = clip.mirror ? 1 - X - W : X;
  return { x: map.kx * left + map.bx, y: map.ky * Y + map.by, w: map.kx * W, h: map.ky * H };
}

/**
 * After an edit: layers follow their shots. A shot that was cut in pieces takes its layers to every piece, and layers
 * of a shot that is gone go with it.
 */
export function carryEffects(effects = [], before = [], after = []) {
  if (!effects.some(e => e.clip)) return effects;
  const now = new Map(after.map(c => [c.id, c])), old = new Map(before.map(c => [c.id, c])), fresh = after.filter(c => !old.has(c.id)), out = [];
  for (const e of effects) {
    if (!e.clip) { out.push(e); continue; }
    if (now.has(e.clip)) out.push(e);
    const from = old.get(e.clip); if (!from) continue;
    for (const c of fresh) {
      if (c.sourceIndex !== from.sourceIndex || c.start < from.start - 0.01 || c.end > from.end + 0.01 || (e.end ?? Infinity) <= c.start || (e.at ?? 0) >= c.end || out.length >= MAX_EFFECTS) continue;
      out.push({ ...e, id: newEffectId(), clip: c.id });
    }
  }
  return out;
}

// ------------------------------------------------------------------------------------------------- presets

const hit = (times, peak, decay, attack = 0.03) => {
  const keys = [];
  for (const t of times) { const a = Math.max(0, r3(t - attack)); if (keys.length && a <= keys.at(-1)[0] + 0.006) { while (keys.length && keys.at(-1)[0] >= a - 0.006) keys.pop(); } keys.push([a, 0], [r3(Math.max(a + 0.01, t)), peak], [r3(t + decay), 0]); }
  return keys;
};
/** Ready-made layers: name → {about, on: needs moments, make({at, end, clip, amount, times}) → effects}. */
export const EFFECT_PRESETS = Object.freeze({
  'teal-orange': { about: 'cool shadows, warm skin and lights', make: s => [{ ...s, type: 'grade', amount: s.amount ?? 1, settings: { contrast: 0.15, wheels: { shadows: '#0a6f86', highlights: '#ffb066', strength: 0.35 }, colors: { orange: { saturation: 0.1 }, blue: { hue: -0.3 }, green: { saturation: -0.35 } } } }] },
  'day-for-night': { about: 'daylight footage as a moonlit night', make: s => [{ ...s, type: 'grade', amount: s.amount ?? 1, settings: { exposure: -1, contrast: 0.15, temperature: -0.8, saturation: -0.35, highlights: -0.45, wheels: { shadows: '#123a7a', mids: '#2b4f9a', strength: 0.4 } } }, { ...s, type: 'vignette', amount: 0.55 }] },
  'golden-hour': { about: 'low warm sun', make: s => [{ ...s, type: 'grade', amount: s.amount ?? 1, settings: { temperature: 0.4, exposure: 0.15, highlights: -0.15, wheels: { highlights: '#ffc27a', shadows: '#5b3a6e', strength: 0.3 }, vibrance: 0.2 } }, { ...s, type: 'glow', amount: 0.25 }] },
  'clean-pop': { about: 'clear and lively, natural skin', make: s => [{ ...s, type: 'grade', amount: s.amount ?? 1, settings: { contrast: 0.18, shadows: 0.2, highlights: -0.2, vibrance: 0.35 } }] },
  'old-film': { about: 'faded warm film with grain', make: s => [{ ...s, type: 'grade', amount: s.amount ?? 1, settings: { saturation: -0.35, temperature: 0.25, blacks: 0.55, whites: -0.2, contrast: -0.1 } }, { ...s, type: 'grain', amount: 0.45 }, { ...s, type: 'vignette', amount: 0.45 }] },
  dream: { about: 'soft glow', make: s => [{ ...s, type: 'glow', amount: s.amount ?? 0.7 }, { ...s, type: 'grade', amount: 1, settings: { shadows: 0.2, contrast: -0.12, vibrance: 0.15 } }] },
  'tilt-shift': { about: 'miniature: sharp band, blurred above and below', make: s => [{ ...s, type: 'blur', amount: s.amount ?? 0.35, mask: { shape: 'rect', x: -0.5, y: 0.34, w: 2, h: 0.36, feather: 0.7, invert: true } }, { ...s, type: 'grade', amount: 1, settings: { vibrance: 0.4, contrast: 0.1 } }] },
  spotlight: { about: 'everything outside an ellipse darker and softer; give mask to place it', make: s => { const mask = { shape: 'ellipse', x: 0.3, y: 0.2, w: 0.4, h: 0.6, feather: 0.5, ...s.mask, invert: true }; return [{ ...s, type: 'grade', amount: s.amount ?? 1, settings: { exposure: -1.1, saturation: -0.3 }, mask }, { ...s, type: 'blur', amount: 0.2, mask }]; } },
  sky: { about: 'deeper blue sky: a gradient from the top', make: s => [{ ...s, type: 'grade', amount: s.amount ?? 1, settings: { exposure: -0.5, highlights: -0.4, colors: { blue: { saturation: 0.35, light: -0.25 }, aqua: { saturation: 0.2 } } }, mask: { shape: 'linear', x: 0, y: 0, w: 1, h: 0.55, ...s.mask } }] },
  'skin-soft': { about: 'softer, brighter skin tones only', make: s => [{ ...s, type: 'blur', amount: 0.05, mask: { ...s.mask, color: 'skin', range: 0.14 } }, { ...s, type: 'grade', amount: s.amount ?? 0.8, settings: { exposure: 0.2, shadows: 0.15 }, mask: { ...s.mask, color: 'skin', range: 0.14 } }] },
  'color-pop': { about: 'black and white except one colour (color:"#rrggbb")', make: s => [{ ...s, color: undefined, type: 'bw', amount: s.amount ?? 1, mask: { ...s.mask, color: s.color ?? '#d02020', range: 0.2, invert: true } }] },
  'beat-punch': { on: true, about: 'a small zoom hit on every moment', make: s => [{ ...s, type: 'punch', keys: hit(s.times, s.amount ?? 0.12, 0.28), ease: 'linear' }] },
  'beat-flash': { on: true, about: 'a white flash on every moment', make: s => [{ ...s, type: 'fill', color: s.color ?? '#ffffff', keys: hit(s.times, s.amount ?? 0.7, 0.22, 0.02), ease: 'linear' }] },
  'beat-glitch': { on: true, about: 'a short glitch on every moment', make: s => [{ ...s, type: 'glitch', keys: hit(s.times, s.amount ?? 0.8, 0.24, 0.04), ease: 'linear' }] },
  'impact-shake': { on: true, about: 'the camera shakes on every moment', make: s => [{ ...s, type: 'shake', keys: hit(s.times, s.amount ?? 0.6, 0.5, 0.02), ease: 'linear' }] },
  'rack-focus': { about: 'starts out of focus and pulls sharp in 1 second', make: (s, d) => [{ ...s, type: 'blur', keys: [[d.at, s.amount ?? 0.5], [r3(Math.min(d.end, d.at + 1)), 0]] }] },
  'cinema-bars': { about: 'bars slide in', make: (s, d) => [{ ...s, type: 'letterbox', keys: [[d.at, 0], [r3(Math.min(d.end, d.at + 0.8)), s.amount ?? 0.5]] }] },
});
/** Effect layers of a preset. `times` (same clock as at/end) are the moments of a hit preset. */
export function presetEffects(name, { at, end, clip, amount, mask, color, times = [], span } = {}) {
  const p = Object.hasOwn(EFFECT_PRESETS, String(name)) ? EFFECT_PRESETS[name] : null;
  if (!p) fail(`preset must be ${Object.keys(EFFECT_PRESETS).join(', ')}.`, 'UNKNOWN_PRESET');
  if (p.on && !times.length) fail(`preset ${name} needs moments: on:"beats", "cuts" or "markers", or times:[…].`);
  const base = { ...(at !== undefined ? { at } : {}), ...(end !== undefined ? { end } : {}), ...(clip ? { clip } : {}), ...(amount !== undefined ? { amount } : {}), ...(mask ? { mask } : {}), ...(color ? { color } : {}), label: name };
  // Hits fill the keys of one layer; a long list becomes more layers.
  const chunks = []; const sorted = [...times].sort((a, b) => a - b); for (let i = 0; i < Math.max(1, sorted.length); i += 60) chunks.push(sorted.slice(i, i + 60));
  return (p.on ? chunks : [[]]).flatMap(part => p.make({ ...base, ...(p.on ? { times: part } : {}) }, { at: at ?? span?.at ?? 0, end: end ?? span?.end ?? LIMITS.editSeconds }).map(e => {
    const { times: _t, ...x } = e; for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k];
    if (x.keys) delete x.amount; if (!['fill', 'duotone'].includes(x.type)) delete x.color; if (EFFECTS[x.type].frame) delete x.mask;
    return normalizeEffect(x);
  }));
}
export { clipDuration };
