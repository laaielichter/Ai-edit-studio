// HDR footage (HLG and PQ in BT.2020: phones, mirrorless cameras, consoles) as a normal BT.709 picture.
// Pure functions: the renderer turns them into a 3D LUT that every FFmpeg build can use, and the editor into a texture.
// Light is worked out in nits; HDR reference white (203 nits, ITU-R BT.2408) lands just under SDR white, so highlights keep room.
export const HDR_TRANSFERS = Object.freeze({ 'arib-std-b67': 'hlg', smpte2084: 'pq' });
export const HDR_NAMES = Object.freeze({ hlg: 'HLG', pq: 'PQ (HDR10)' });
export const REFERENCE_WHITE = 203;
const PEAK = 1000, GAMMA = 2.4;

// ITU-R BT.2100
const pqToNits = v => { const p = Math.max(0, v) ** (1 / 78.84375); return 10000 * (Math.max(0, p - 0.8359375) / (18.8515625 - 18.6875 * p)) ** (1 / 0.1593017578125); };
const A = 0.17883277, B = 1 - 4 * A, C = 0.5 - A * Math.log(4 * A);
const hlgToScene = v => (v <= 0.5 ? v * v / 3 : (Math.exp((v - C) / A) + B) / 12);
/** Signal 0–1 (R'G'B', BT.2020) → light in nits. */
export function hdrToNits(kind, r, g, b) {
  if (kind === 'pq') return [pqToNits(r), pqToNits(g), pqToNits(b)];
  const s = [hlgToScene(r), hlgToScene(g), hlgToScene(b)], y = 0.2627 * s[0] + 0.678 * s[1] + 0.0593 * s[2], k = PEAK * Math.max(y, 1e-6) ** 0.2;
  return s.map(v => v * k);
}
/** Light relative to reference white → SDR light 0–1: straight up to the skin and paper tones, then a soft shoulder up to the peak. */
const KNEE = 0.5, GAIN = 0.8, TOP = (PEAK / REFERENCE_WHITE) * GAIN;
const shoulder = x => {
  const v = x * GAIN; if (v <= KNEE) return v; if (v >= TOP) return 1;
  // Slope 1 at the knee, flat at the peak.
  const t = (v - KNEE) / (TOP - KNEE), s = (TOP - KNEE) / (1 - KNEE); return KNEE + (1 - KNEE) * (s * t / (1 + (s - 1) * t));
};
/** One colour of the HDR signal → the BT.709 signal, all 0–1. */
export function hdrToSdr(kind, r, g, b) {
  const [R, G, B2] = hdrToNits(kind, r, g, b).map(v => v / REFERENCE_WHITE);
  // Half on the brightest channel (keeps the hue), half per channel (lets very bright colours go to white, as film does).
  const top = Math.max(R, G, B2, 1e-6), k = shoulder(top) / top, mix = [R, G, B2].map(v => 0.5 * v * k + 0.5 * shoulder(v));
  let c = [1.6605 * mix[0] - 0.5876 * mix[1] - 0.0728 * mix[2], -0.1246 * mix[0] + 1.1329 * mix[1] - 0.0083 * mix[2], -0.0182 * mix[0] - 0.1006 * mix[1] + 1.1187 * mix[2]];
  // Colours outside BT.709 move towards grey of the same brightness until they fit, so detail stays.
  const y = Math.min(1, Math.max(0, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2])); let s = 1;
  for (const v of c) { if (v < 0) s = Math.min(s, y / Math.max(1e-9, y - v)); if (v > 1) s = Math.min(s, (1 - y) / Math.max(1e-9, v - y)); }
  c = c.map(v => Math.min(1, Math.max(0, y + (v - y) * s)));
  return c.map(v => v ** (1 / GAMMA));
}

// ------------------------------------------------------------------------------------------------- HDR out (HLG)
const nitsToHlg = (r, g, b) => { // light in nits, BT.2020 → HLG signal of a 1000-nit display
  const y = Math.max(1e-7, (0.2627 * r + 0.678 * g + 0.0593 * b) / PEAK), k = y ** (-1 / 6) / PEAK;
  return [r, g, b].map(v => { const s = Math.max(0, v * k); return Math.min(1, s <= 1 / 12 ? Math.sqrt(3 * s) : A * Math.log(12 * s - B) + C); });
};
const code = v => Math.sign(v) * Math.abs(v) ** (1 / GAMMA), light = v => Math.sign(v) * Math.abs(v) ** GAMMA;
const to2020 = ([r, g, b]) => [0.6274 * r + 0.3293 * g + 0.0433 * b, 0.0691 * r + 0.9195 * g + 0.0114 * b, 0.0164 * r + 0.088 * g + 0.8956 * b];
const to709 = ([r, g, b]) => [1.6605 * r - 0.5876 * g - 0.0728 * b, -0.1246 * r + 1.1329 * g - 0.0083 * b, -0.0182 * r - 0.1006 * g + 1.1187 * b];
/** A BT.709 colour → HLG at the same brightness: SDR white lands on reference white (203 nits, signal 0.75). */
export const sdrToHlg = (r, g, b) => nitsToHlg(...to2020([r, g, b].map(light)).map(v => Math.max(0, v) * REFERENCE_WHITE));
/** The way back: the SDR colour of an HLG one, exactly up to reference white; what is brighter is cut off there. */
export const hlgToSdr = (r, g, b) => to709(hdrToNits('hlg', r, g, b).map(v => v / REFERENCE_WHITE)).map(v => Math.min(1, Math.max(0, v)) ** (1 / GAMMA));
/** PQ → HLG; what is brighter than the 1000 nits of HLG keeps its colour and stops there. */
export const pqToHlg = (r, g, b) => { const n = hdrToNits('pq', r, g, b), top = Math.max(1, Math.max(...n) / PEAK); return nitsToHlg(...n.map(v => v / top)); };
const nitsToPq = n => { const y = (Math.min(10000, Math.max(0, n)) / 10000) ** 0.1593017578125; return ((0.8359375 + 18.8515625 * y) / (1 + 18.6875 * y)) ** 78.84375; };
/** HLG → PQ with the same light on a 1000-nit display (reference white 203 nits, signal 0.58). */
export const hlgToPq = (r, g, b) => hdrToNits('hlg', r, g, b).map(nitsToPq);
/**
 * A colour function made for SDR (a grade, a .cube look) for the HLG picture: up to reference white it gives exactly the
 * SDR result; `highlights` keeps what is brighter, in the colour the function gives that hue at full brightness.
 */
export function onHlg(fn, { highlights = true } = {}) {
  return (r, g, b) => {
    const c = to709(hdrToNits('hlg', r, g, b).map(v => v / REFERENCE_WHITE)).map(code), top = highlights ? Math.max(1, ...c) : 1;
    const inside = c.map(v => Math.min(1, Math.max(0, v / top))), out = fn(...inside);
    // A colour outside BT.709 keeps the part that the function cannot see.
    return nitsToHlg(...to2020(out.map((v, i) => light(v * top + (highlights ? Math.min(0, c[i]) : 0)))).map(v => Math.max(0, v) * REFERENCE_WHITE));
  };
}
