// HDR sources in the render and in every picture made from a source: one LUT per kind of HDR, made once, and the
// filters around it. No zscale or libplacebo needed: any FFmpeg with lut3d can do it.
import fsSync from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { DATA_ROOT, StudioError, safeResolveWithin } from './paths.mjs';
import { splitOutside } from './matrix.mjs';
import { cubeFile } from '../public/effects.js';
import { HDR_TRANSFERS, hdrToSdr, hlgToPq, hlgToSdr, onHlg, pqToHlg, sdrToHlg } from '../public/hdr.js';

const HDR_LUT_VERSION = 1, SIZE = 65;
const files = new Map();
const slashes = file => file.replaceAll('\\', '/').replaceAll(':', '\\:').replaceAll("'", "'\\\\\\''");
/** A colour function as a .cube file in the data folder, made once. */
function lutFile(name, fn, title, size = SIZE) {
  if (files.has(name) && fsSync.existsSync(files.get(name))) return files.get(name);
  const dir = safeResolveWithin(DATA_ROOT, 'grades'), file = path.join(dir, `${name}.cube`);
  if (!fsSync.existsSync(file)) {
    fsSync.mkdirSync(dir, { recursive: true });
    const partial = path.join(dir, `.${randomUUID()}.partial`);
    fsSync.writeFileSync(partial, cubeFile(fn, title, size));
    try { fsSync.renameSync(partial, file); } catch (e) { fsSync.rmSync(partial, { force: true }); if (!fsSync.existsSync(file)) throw e; }
  }
  files.set(name, file); return file;
}
const hdrLut = kind => lutFile(`hdr-${kind}-${HDR_LUT_VERSION}`, (r, g, b) => hdrToSdr(kind, r, g, b), `HDR ${kind} to SDR`);
/** 'hlg', 'pq' or null for what ffprobe says about a video stream. */
export const hdrKind = video => HDR_TRANSFERS[video?.colorTransfer] ?? null;
/** Dolby Vision profile 5 has no picture that other software can read: it would come out green and purple. */
export function refuseUnreadableHdr(video, name) {
  if (video?.dolbyVision === 5) throw new StudioError('HDR_NOT_SUPPORTED', `${name} is Dolby Vision profile 5, which has no HDR10 or HLG picture inside. Export it as HLG, HDR10 or SDR first.`);
}
/** Filters that turn an HDR picture into the BT.709 picture the edit works in, ending in a comma; '' for SDR. */
export function fromHdr(kind) {
  if (!kind) return '';
  return `scale=in_color_matrix=bt2020:in_range=tv:out_range=pc:flags=bicubic,format=gbrp10le,lut3d=file='${slashes(hdrLut(kind))}':interp=tetrahedral,`
    + 'scale=out_color_matrix=bt709:in_range=pc:out_range=tv:flags=bicubic,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709,';
}

// ------------------------------------------------------------------------------------------------- HDR export
// An HDR export works in HLG (BT.2020, 10 bit) from the first filter to the last: HLG footage goes through untouched,
// SDR pictures, texts and logos land at reference white, and only highlights of HDR footage are brighter than that.
const HLG_TAGS = 'setparams=range=tv:color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc';
/**
 * Filters that turn any source into the HLG working picture, ending in a comma. `alpha`: the source may be see-through.
 * Video without colour tags is read as BT.709, as players do; `still`: a picture file knows its own colours.
 */
export function toHlg(kind, { alpha = false, still = alpha } = {}) {
  if (kind === 'hlg') return `scale=in_color_matrix=bt2020:out_color_matrix=bt2020:in_range=tv:out_range=tv:flags=bicubic,format=yuv420p10le,${HLG_TAGS},`;
  const lut = kind === 'pq' ? lutFile('pq-to-hlg-1', pqToHlg, 'PQ to HLG') : lutFile('sdr-to-hlg-1', sdrToHlg, 'SDR to HLG', 33);
  const rgb = alpha ? 'gbrap10le' : 'gbrp10le', yuv = alpha ? 'yuva420p10le' : 'yuv420p10le';
  return `scale=${kind === 'pq' ? 'in_color_matrix=bt2020:in_range=tv:' : still ? '' : 'in_color_matrix=bt709:'}out_range=pc:flags=bicubic,format=${rgb},lut3d=file='${slashes(lut)}':interp=tetrahedral,`
    + `scale=out_color_matrix=bt2020:in_range=pc:out_range=tv:flags=bicubic,format=${yuv},${HLG_TAGS},`;
}
/**
 * Lines that run an 8-bit filter on the 10-bit working picture without losing the two extra bits. The picture goes in four
 * times, each copy a quarter of an 8-bit step apart: for every 10-bit value v, ⌊v/4⌋ + ⌊(v+1)/4⌋ + ⌊(v+2)/4⌋ + ⌊(v+3)/4⌋ = v,
 * so the four results added up are the 10-bit result. Only for filters that treat equal frames equally.
 */
export function inTenBit(from, to, filter) {
  const steps = [0, 1, 2, 3], tag = `${to}_ten`;
  return [`[${from}]format=yuv420p10le,split=4${steps.map(k => `[${tag}${k}]`).join('')}`,
    ...steps.map(k => { const f = `'4*trunc(min(val+${k},1023)/4)'`; return `[${tag}${k}]lutyuv=y=${f}:u=${f}:v=${f},format=yuv420p,${filter},format=yuv420p10le[${tag}${k}r]`; }),
    `${steps.map(k => `[${tag}${k}r]`).join('')}mix=inputs=4:weights='1 1 1 1',${HLG_TAGS}[${to}]`];
}
/** The last filters of an HDR10 export, starting with a comma: the finished HLG picture as PQ. '' when the export stays HLG. */
export function toExport(kind) {
  if (kind !== 'pq') return '';
  return `,scale=in_color_matrix=bt2020:in_range=tv:out_range=pc:flags=bicubic,format=gbrp10le,lut3d=file='${slashes(lutFile('hlg-to-pq-1', hlgToPq, 'HLG to PQ'))}':interp=tetrahedral,`
    + 'scale=out_color_matrix=bt2020:in_range=pc:out_range=tv:flags=bicubic,format=yuv420p10le,setparams=range=tv:color_primaries=bt2020:color_trc=smpte2084:colorspace=bt2020nc';
}
/** Filters that show an HDR export of ours on an SDR screen, with the colours its SDR export has; '' for a normal one. */
export function viewHdr(kind) {
  if (!kind) return '';
  const lut = kind === 'pq' ? lutFile('pq-to-sdr-1', (...c) => hlgToSdr(...pqToHlg(...c)), 'PQ to SDR') : lutFile('hlg-to-sdr-1', hlgToSdr, 'HLG to SDR');
  return `scale=in_color_matrix=bt2020:in_range=tv:out_range=pc:flags=bicubic,format=gbrp10le,lut3d=file='${slashes(lut)}':interp=tetrahedral,`
    + 'scale=out_color_matrix=bt709:in_range=pc:out_range=tv:flags=bicubic,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709,';
}
/** A .cube text as a function of one colour (values between its points are mixed). */
export function cubeFunction(text) {
  const size = Number(String(text).match(/^\s*LUT_3D_SIZE\s+(\d+)/m)?.[1]), row = name => String(text).match(new RegExp(`^\\s*${name}\\s+(.+)$`, 'm'))?.[1].trim().split(/\s+/).map(Number);
  const lo = row('DOMAIN_MIN') ?? [0, 0, 0], hi = row('DOMAIN_MAX') ?? [1, 1, 1], t = new Float32Array(size ** 3 * 3); let n = 0;
  for (const line of String(text).split(/\r?\n/)) { const l = line.trim(); if (!l || l.startsWith('#') || /^[A-Z]/.test(l)) continue; for (const v of l.split(/\s+/)) t[n++] = Number(v); }
  if (!(size >= 2) || n !== t.length) throw new StudioError('INVALID_LUT', 'This .cube LUT could not be read.');
  return (...rgb) => {
    const p = rgb.map((v, i) => Math.min(size - 1, Math.max(0, (v - lo[i]) / (hi[i] - lo[i]) * (size - 1)))), a = p.map(v => Math.min(size - 2, Math.floor(v))), f = p.map((v, i) => v - a[i]), out = [0, 0, 0];
    for (let c = 0; c < 8; c++) {
      const d = [c & 1, (c >> 1) & 1, c >> 2], w = d.reduce((m, on, i) => m * (on ? f[i] : 1 - f[i]), 1); if (!w) continue;
      const at = ((a[2] + d[2]) * size * size + (a[1] + d[1]) * size + a[0] + d[0]) * 3; for (let i = 0; i < 3; i++) out[i] += w * t[at + i];
    }
    return out;
  };
}
/** The LUT of a grade, colour effect or look, made for SDR, as the LUT that does the same in the HLG picture. */
export function hlgLut(file, { highlights = true } = {}) {
  const text = fsSync.readFileSync(file, 'utf8'), key = createHash('sha1').update(text).digest('hex').slice(0, 20);
  return lutFile(`hlg-${key}${highlights ? '' : '-flat'}-1`, onHlg(cubeFunction(text), { highlights }), 'AI Edit Studio HLG');
}

/**
 * A chain of colour filters made for SDR, as one LUT for the HLG picture: FFmpeg runs it once over a table of colours,
 * so an HDR export has exactly the colours of the SDR one.
 */
export async function hlgFilterLut(chain, run) {
  const size = 33, name = `hlg-${createHash('sha1').update(`${chain}|2`).digest('hex').slice(0, 20)}`, cells = Buffer.alloc(size ** 3 * 16 * 3), row = size * 4;
  const known = path.join(DATA_ROOT, 'grades', `${name}.cube`); if (fsSync.existsSync(known)) return known;
  // Every colour is a square of 4 × 4 pixels, so filters that work in yuv420p give the colour itself.
  const each = visit => { for (let b = 0; b < size; b++) for (let g = 0; g < size; g++) for (let r = 0; r < size; r++) visit(r, g, b, ((b * size + g) * 4 * row + r * 4) * 3); };
  each((r, g, b, at) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) [r, g, b].forEach((v, i) => { cells[at + (y * row + x) * 3 + i] = Math.round(v / (size - 1) * 255); }); });
  const dir = safeResolveWithin(DATA_ROOT, 'grades'), id = randomUUID(), before = path.join(dir, `.${id}.in`), after = path.join(dir, `.${id}.out`);
  fsSync.mkdirSync(dir, { recursive: true });
  try {
    fsSync.writeFileSync(before, cells);
    await run(['-hide_banner', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${row}x${size * size * 4}`, '-i', before, '-vf',
      `scale=out_color_matrix=bt709:out_range=tv:flags=neighbor,format=yuv444p,setparams=range=tv:colorspace=bt709,${chain},scale=in_color_matrix=bt709:in_range=tv:out_range=pc:flags=neighbor,format=rgb24`, '-frames:v', '1', '-f', 'rawvideo', after]);
    const got = fsSync.readFileSync(after), rows = []; each((r, g, b, at) => { const p = at + (row + 1) * 3; rows.push(`${got[p] / 255} ${got[p + 1] / 255} ${got[p + 2] / 255}`); });
    return lutFile(name, onHlg(cubeFunction(`LUT_3D_SIZE ${size}\n${rows.join('\n')}`)), 'AI Edit Studio HLG');
  } finally { fsSync.rmSync(before, { force: true }); fsSync.rmSync(after, { force: true }); }
}

const NAMED = { white: 'ffffff', black: '000000' };
/** A colour of a text or a box (white, black, 0xRRGGBB, #RRGGBB) at the brightness it has in SDR. */
export function hlgColor(value) {
  const hex = NAMED[value] ?? value.replace(/^0x|^#/, '');
  return `0x${sdrToHlg(...[0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}
const COLOR = /\b(white|black|0x[0-9a-f]{6}|#[0-9a-f]{6})\b/gi;
/** The colours of a subtitle file (&HAABBGGRR) at the brightness they have in SDR. */
export const hlgAss = text => String(text).replace(/&H([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})([0-9A-F]{2})/gi, (_, a, b, g, r) => { const c = hlgColor(r + g + b); return `&H${a}${c.slice(6, 8)}${c.slice(4, 6)}${c.slice(2, 4)}`; });

const optionsOf = text => Object.fromEntries(splitOutside(text, ':').map(p => { const at = p.indexOf('='); return [p.slice(0, at), p.slice(at + 1)]; }));
const bare = v => String(v).replace(/^'|'$/g, '');
/** RGB → the 10-bit HLG picture, with the matrix said out loud: FFmpeg versions differ in what they take when it is not. */
const TO_YUV = `scale=out_color_matrix=bt2020:out_range=tv,format=yuv420p10le,${HLG_TAGS}`;
const RGB_WORK = new Set(['blend', 'rgbashift', 'curves', 'lut3d', 'colorbalance']);
const DEEP = { yuv420p: 'yuv420p10le', yuva420p: 'yuva420p10le', gbrp: 'gbrp10le' };
/**
 * The filter graph of the edit for an HDR export: the same graph, with every picture in 10 bit. FFmpeg's 8-bit filters
 * (eq, zoompan, vignette, drawbox, alphamerge) would quietly bring the picture back to 8 bit; each is replaced by
 * filters that do the same in 10 bit. Colours of texts and boxes get the brightness they have in SDR.
 */
export function hdrGraph(graph, { width, height, fps }) {
  const lines = []; let id = 0;
  for (const line of String(graph).split(';\n').map(l => l.replace(/;?\s*$/, '')).filter(Boolean)) {
    // The grey pictures of masks stay as they are: they are measured in 8-bit steps and never seen.
    // So do the lines of inTenBit, which are 8 bit on purpose.
    if (/\[fx\w*_(cv|q)\d+\]$/.test(line) || /_ten\d/.test(line)) { lines.push(line); continue; }
    const [, pads, body, outs] = line.match(/^((?:\[[^\]]+\])*)([\s\S]*?)((?:\[[^\]]+\])*)$/), chain = splitOutside(body, ',');
    let start = pads, done = [];
    // The chain so far ends on a new pad, so a filter that needs more than one input can follow.
    const cut = () => { const pad = `hd${id++}`; lines.push(`${start}${done.length ? done.join(',') : 'null'}[${pad}]`); done = []; return pad; };
    const resume = () => { const pad = `hd${id++}`; start = `[${pad}]`; return pad; };
    let name = '', rgb = false;
    for (const filter of chain) {
      const before = name, at = filter.indexOf('='), args = at < 0 ? '' : filter.slice(at + 1);
      name = (at < 0 ? filter : filter.slice(0, at)).split('@')[0];
      if (name === 'format') rgb = /^(gbr|rgb)/.test(args);
      // The colour settings of an SDR shot are BT.709 and say so themselves (safeChain).
      if (name === 'scale' && /in_color_matrix=bt709/.test(args)) rgb = true;
      // A LUT works in RGB. The way there and back is said out loud: older FFmpeg takes another matrix on the way back.
      if (name === 'lut3d' && !rgb) { done.push('scale=in_color_matrix=bt2020:in_range=tv:out_range=pc:flags=bicubic', 'format=gbrp10le', filter, 'scale=out_color_matrix=bt2020:in_range=pc:out_range=tv:flags=bicubic', 'format=yuv420p10le', HLG_TAGS); continue; }
      if (name === 'format' && DEEP[args]) {
        // Canvases and bars are drawn in RGB, so their colour goes to YUV the way HDR wants it.
        if (/^color=/.test(body)) done.push('format=gbrap10le', `scale=out_color_matrix=bt2020:out_range=tv,format=${args === 'gbrp' ? 'yuv420p10le' : DEEP[args]}`, HLG_TAGS); else if (args === 'yuv420p' && RGB_WORK.has(before)) done.push(TO_YUV); else done.push(`format=${DEEP[args]}`);
        continue;
      }
      // A mask on a colour or on brightness is measured on the SDR picture, so it takes the same parts as in SDR.
      if (outs.match(/_k[cl]m\]$/) && filter === chain[0]) done.push(fromHdr('hlg').slice(0, -1));
      if (name === 'alphamerge') {
        // [picture][grey]alphamerge → a 10-bit picture whose alpha is the grey picture.
        const [picture, grey] = pads.match(/\[[^\]]+\]/g), k = id++;
        lines.push(`${grey}setparams=range=pc,scale=in_range=pc:out_range=pc,format=gray10le,setsar=1[hd${k}a]`, `${picture}format=yuv420p10le,setsar=1,extractplanes=y+u+v[hd${k}p0][hd${k}p1][hd${k}p2]`);
        start = `[hd${k}p0][hd${k}p1][hd${k}p2][hd${k}a]`; done.push('mergeplanes=0x00102030:yuva420p10le'); continue;
      }
      if (name === 'eq') {
        const o = optionsOf(args), c = Number(o.contrast ?? 1), b = Number(o.brightness ?? 0), s = Number(o.saturation ?? 1), g = Number(o.gamma ?? 1);
        const y = `(val/1023-0.5)*${c}+${(0.5 + b).toFixed(4)}`;
        done.push('format=yuv420p10le', `lutyuv=y='1023*${g === 1 ? `clip(${y},0,1)` : `pow(clip(${y},0,1),${(1 / g).toFixed(5)})`}'${s === 1 ? '' : `:u='512+(val-512)*${s}':v='512+(val-512)*${s}'`}`); continue;
      }
      if (name === 'vignette') {
        const k = id++, from = cut(), angle = bare(optionsOf(args).angle);
        lines.push(`color=c=black:s=${width}x${height}:r=${fps}:d=${(1 / fps).toFixed(5)},format=gray16le,geq=lum='65535*pow(cos((${angle})*hypot(X-W/2,Y-H/2)/hypot(W/2,H/2)),4)',setparams=range=pc,scale=in_range=pc:out_range=pc,format=gbrp10le,loop=loop=-1:size=1:start=0,setpts=N/(${fps}*TB)[hd${k}m]`);
        lines.push(`[${from}]format=gbrp10le[hd${k}g]`, `[hd${k}g][hd${k}m]blend=all_mode=multiply:shortest=1,${TO_YUV}[${resume()}]`); continue;
      }
      if (name === 'zoompan') {
        // Scaled frame by frame and laid on a frame of twice the size: moves in half pixels, without steps.
        const o = optionsOf(args), time = v => bare(v).replace(/\b[io]t\b/g, 't'), from = cut(), k = id++, [w, h] = o.s.split('x').map(v => Number(v) * 2);
        const spot = (v, size, full, axis) => time(v).replaceAll(`i${axis}`, axis).replace(/\bzoom\b/g, `(${size}/${full})`);
        lines.push(`[${from}]scale=w='2*trunc(${w / 2}*(${time(o.z)})+0.5)':h='2*trunc(${h / 2}*(${time(o.z)})+0.5)':eval=frame:flags=bicubic[hd${k}z]`, `color=c=black:s=${w}x${h}:r=${o.fps},format=yuv420p10le,${HLG_TAGS}[hd${k}b]`,
          `[hd${k}b][hd${k}z]overlay=x='-(${spot(o.x, 'w', w, 'w')})':y='-(${spot(o.y, 'h', h, 'h')})':shortest=1:format=yuv420p10,scale=${w / 2}:${h / 2}:flags=bicubic[${resume()}]`); continue;
      }
      if (name === 'drawbox') {
        const o = optionsOf(args), from = cut(), k = id++, enable = args.match(/enable='[^']*'/)?.[0], c = hlgColor(o.color);
        if (o.w === 'iw') lines.push(`[${from}]format=gbrp10le,${solid(c)},${TO_YUV}[${resume()}]`);
        else lines.push(`[${from}]split=2[hd${k}a][hd${k}b]`, `[hd${k}b]crop=${o.w}:${o.h}:${o.x}:${o.y},format=gbrp10le,${solid(c)},${TO_YUV}[hd${k}s]`, `[hd${k}a][hd${k}s]overlay=x=${o.x}:y=${o.y}:format=yuv420p10${enable ? `:${enable}` : ''}[${resume()}]`);
        continue;
      }
      if (name === 'overlay') { done.push(`${filter.replace(/:format=(gbrp|auto)\b/, '')}:format=yuv420p10`); continue; }
      if (name === 'xfade' && /fadewhite/.test(args)) {
        // FFmpeg's dip to white is 1000 nits here. A layer at reference white comes up fast over the cut and goes slowly.
        const o = optionsOf(args), k = id++, D = Number(o.duration), up = Math.max(1 / fps, D * 0.2);
        lines.push(`${pads}xfade=transition=fade:duration=${up.toFixed(6)}:offset=${o.offset}[hd${k}x]`);
        lines.push(`color=c=${hlgColor('white')}:s=${width}x${height}:r=${fps}:d=${D.toFixed(6)},format=gbrap10le,scale=out_color_matrix=bt2020:out_range=tv,format=yuva420p10le,${HLG_TAGS},fade=t=in:st=0:d=${up.toFixed(6)}:alpha=1,fade=t=out:st=${up.toFixed(6)}:d=${(D - up).toFixed(6)}:alpha=1,setpts=PTS+${o.offset}/TB[hd${k}w]`);
        lines.push(`[hd${k}x][hd${k}w]overlay=x=0:y=0:eof_action=pass:format=yuv420p10[${resume()}]`); continue;
      }
      if (name === 'drawtext' || name === 'showwaves' || name === 'pad' || (name === 'color' && outs === '[pbar]')) { done.push(splitOutside(filter, ':').map(o => (/^(drawtext=|pad=)?[a-z]*(file|w|x|y|alpha|enable)=/.test(o) ? o : o.replace(COLOR, hlgColor))).join(':')); continue; }
      done.push(filter);
    }
    lines.push(`${start}${done.length ? done.join(',') : 'null'}${outs}`);
  }
  return `${lines.join(';\n')};\n`;
}
const solid = color => { const [r, g, b] = [2, 4, 6].map(i => Math.round(parseInt(color.slice(i, i + 2), 16) / 255 * 1023)); return `lutrgb=r=${r}:g=${g}:b=${b}`; };
