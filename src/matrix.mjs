// The colour matrix of the picture, said out loud. Video keeps its colours in YUV, and there are two ways to do that: BT.601
// (photos, JPEG, old and some phone video) and BT.709 (HD video). FFmpeg guesses where nobody says which one it is, older
// versions differently from newer ones, and every wrong guess moves reds and greens a little. So the whole edit works in
// BT.709: sources are brought to it once, and every filter that works in RGB gets a stated way there and back.

const TAG = 'setparams=colorspace=bt709', IN = 'scale=in_color_matrix=bt709', OUT = 'scale=out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd';
/**
 * Filters that bring a source to BT.709, ending in a comma. `matrix` is what ffprobe says (color_space); video without a
 * label is BT.709, as players take it, and a photo without one is BT.601 (undefined: nobody looked). `alpha`: the source
 * may be see-through.
 */
export function to709(matrix, { still = false, alpha = false } = {}) {
  if (matrix === 'bt709' || (matrix === undefined && !still)) return '';
  const unknown = !matrix || matrix === 'unknown' || matrix === 'reserved';
  if (unknown && !still) return `${TAG},`;
  return `scale=${unknown ? 'in_color_matrix=bt601:' : ''}out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd,format=${alpha ? 'yuva420p' : 'yuv420p'},${TAG}:range=tv,`;
}
/** The same for a source record of a project. */
export const sourceTo709 = source => to709(source?.video?.colorSpace, { still: Boolean(source?.still) });
/** The last filters of a JPEG, starting with a comma: every program reads a JPEG as full-range BT.601. */
export const JPEG = ',scale=in_color_matrix=bt709:out_color_matrix=bt601:out_range=pc:flags=bicubic+accurate_rnd,format=yuvj420p';
/** The same for WebP, which is BT.601 too, in the smaller range. */
export const WEBP = ',scale=in_color_matrix=bt709:out_color_matrix=bt601:out_range=tv:flags=bicubic+accurate_rnd,format=yuv420p';

const RGB_FILTERS = new Set(['colorbalance', 'colortemperature', 'curves', 'lut3d', 'rgbashift', 'colorchannelmixer']);
/** Splits at `mark` where it is not inside quotes or escaped. */
export function splitOutside(text, mark) {
  const out = ['']; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && !quoted) { out[out.length - 1] += c + (text[++i] ?? ''); continue; }
    if (c === "'") quoted = !quoted;
    if (c === mark && !quoted) out.push(''); else out[out.length - 1] += c;
  }
  return out;
}
const kindOf = format => (/^(gbra|rgba|bgra|argb|abgr)/.test(format) ? 'rgba' : /^(gbr|rgb|bgr)/.test(format) ? 'rgb' : /^gray/.test(format) ? 'gray' : /^yuva/.test(format) ? 'yuva' : 'yuv');
const isRgb = kind => kind === 'rgb' || kind === 'rgba';
/** A chain of filters with stated matrices. Returns the chain and what comes out: yuv, yuva, rgb, rgba, gray or null (not known). */
export function safeChain(chain, kind = 'yuv') {
  const out = []; let open = false;
  const close = () => { if (!open) return; out.push(OUT, `format=${kind === 'yuva' ? 'yuva420p' : 'yuv420p'}`, `${TAG}:range=tv`); open = false; };
  for (const filter of splitOutside(chain, ',')) {
    const at = filter.indexOf('='), name = (at < 0 ? filter : filter.slice(0, at)).split('@')[0], args = at < 0 ? '' : filter.slice(at + 1);
    if (RGB_FILTERS.has(name) && (kind === 'yuv' || kind === 'yuva')) { if (!open) out.push(IN); open = true; out.push(filter); continue; }
    close();
    if (name === 'format') {
      const next = kindOf(args);
      if (isRgb(kind) && next.startsWith('yuv')) out.push(OUT, filter, `${TAG}:range=tv`);
      else if (kind?.startsWith('yuv') && isRgb(next)) out.push(IN, filter);
      else out.push(filter);
      kind = next; continue;
    }
    // Conversions that are already stated.
    if (name === 'scale' && /out_color_matrix=/.test(args)) kind = 'stated';
    else if (name === 'extractplanes' || name === 'alphaextract') kind = 'gray';
    out.push(filter);
  }
  close();
  return { chain: out.join(','), kind };
}
/** A whole filter graph (lines that end in ";\n") with stated matrices. */
export function safeGraph(graph) {
  const pads = new Map(), lines = [];
  for (const line of String(graph).split(';\n').map(l => l.replace(/;?\s*$/, '')).filter(Boolean)) {
    const [, ins, body, outs] = line.match(/^((?:\[[^\]]+\])*)([\s\S]*?)((?:\[[^\]]+\])*)$/), inputs = ins.match(/\[[^\]]+\]/g) ?? [];
    if (/^\[\d+:a/.test(ins) || /^\s*(a[a-z]+src|aformat|anull)/.test(body)) { lines.push(line); continue; }
    let first = inputs[0] ? pads.get(inputs[0]) ?? (/^\[\d+:v/.test(inputs[0]) ? 'yuv' : null) : null, start = ins;
    if (/^overlay=/.test(body) && !/format=(gbrp|rgb)/.test(body)) {
      // A logo or a drawing in RGB goes onto the picture as BT.709.
      start = inputs.map(pad => { if (!isRgb(pads.get(pad))) return pad; const named = `[${pad.slice(1, -1)}m]`; lines.push(`${pad}${OUT},format=yuva420p,${TAG}:range=tv${named}`); return named; }).join('');
      if (isRgb(first)) first = 'yuv';
    }
    const safe = safeChain(body, first);
    for (const pad of outs.match(/\[[^\]]+\]/g) ?? []) pads.set(pad, /^overlay=.*format=gbrp/.test(body) ? 'rgb' : safe.kind);
    lines.push(`${start}${safe.chain}${outs}`);
  }
  return `${lines.join(';\n')};\n`;
}
