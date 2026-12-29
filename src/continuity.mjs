// How a finished render flows from shot to shot, measured on the frames around every hard cut:
//  - the same view whose colour or brightness jumps (two takes, an automatic exposure that changed);
//  - the same view that hops a little (a jump cut the edit list does not show, because the takes are far apart);
//  - movement that turns around: the picture runs to the left, and after the cut to the right.
// Two different views may differ in everything, so those are never compared on colour. Signals for a second look, not errors.
import { spawn } from 'node:child_process';
import { endWithJob, jobStopped, killProcess } from './process.mjs';
import { StudioError } from './paths.mjs';
import { findFfmpegTools } from './ffmpeg.mjs';

const W = 96, H = 54, SIZE = W * H * 3, FPS = 12, REACH = 0.45;
const r2 = v => Math.round(v * 100) / 100, mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

/** One pass through the render; keeps only the small frames near a cut. → Map(cut index → {before: [...], after: [...]}) */
export async function framesAroundCuts(file, cuts, { tools = findFfmpegTools(), view = '' } = {}) {
  const out = new Map(cuts.map((_, i) => [i, { before: [], after: [] }])); if (!cuts.length) return out;
  const child = endWithJob(spawn(tools.ffmpeg, ['-hide_banner', '-nostdin', '-v', 'error', '-protocol_whitelist', 'file,pipe', '-i', file, '-an', '-t', (cuts.at(-1) + 1).toFixed(3), '-vf', `${view}fps=${FPS},scale=${W}:${H}:flags=area,format=rgb24`, '-f', 'rawvideo', 'pipe:1'], { windowsHide: true }));
  let err = '', failure = null; child.stderr.on('data', c => { err = (err + c).slice(-1500); }); child.once('error', e => { failure = e; });
  const closed = new Promise(r => child.once('close', r)), timer = setTimeout(() => killProcess(child), 15 * 60_000); timer.unref?.();
  let rest = Buffer.alloc(0), n = 0, first = 0;
  try {
    for await (const chunk of child.stdout) {
      let data = rest.length ? Buffer.concat([rest, chunk]) : chunk;
      for (; data.length >= SIZE; data = data.subarray(SIZE), n++) {
        const t = n / FPS; while (first < cuts.length && cuts[first] < t - REACH) first++;
        // the frame on the cut itself can be of either side: leave it out
        for (let i = first; i < cuts.length && cuts[i] < t + REACH; i++) if (Math.abs(t - cuts[i]) > 0.06) out.get(i)[t < cuts[i] ? 'before' : 'after'].push(Uint8Array.from(data.subarray(0, SIZE)));
      }
      rest = Buffer.from(data);
    }
    await closed; if (child.stoppedByJob) throw jobStopped(); if (failure) throw new StudioError('WATCH_FRAME', failure.message);
  } finally { clearTimeout(timer); if (child.exitCode === null) killProcess(child); }
  if (!n) throw new StudioError('WATCH_FRAME', `No frames. ${err.trim()}`.trim());
  return out;
}

const grey = f => { const g = new Float32Array(W * H); for (let i = 0; i < g.length; i++) g[i] = 0.299 * f[i * 3] + 0.587 * f[i * 3 + 1] + 0.114 * f[i * 3 + 2]; return g; };
/** How alike two pictures are apart from their brightness and contrast: 1 = the same view, 0 = nothing in common. */
export function sameView(a, b) {
  const ma = mean(Array.from(a)), mb = mean(Array.from(b)); let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; xy += x * y; xx += x * x; yy += y * y; }
  return xx / a.length < 20 || yy / b.length < 20 ? 0 : xy / Math.sqrt(xx * yy); // a flat picture is alike to nothing
}
/** Sideways movement of the whole picture between two frames, in pixels of the small frame (positive: to the right). */
export function drift(a, b) {
  let best = Infinity, still = 0, shift = 0;
  for (let dx = -9; dx <= 9; dx++) {
    let s = 0, n = 0; for (let y = 4; y < H - 4; y += 2) for (let x = 10; x < W - 10; x++) { s += Math.abs(b[y * W + x] - a[y * W + x - dx]); n++; }
    s /= n; if (dx === 0) still = s; if (s < best - 1e-6) { best = s; shift = dx; }
  }
  return still > 2 && best < still * 0.6 ? shift : 0; // only a movement that really explains the change
}
const colour = f => { let r = 0, g = 0, b = 0; for (let i = 0; i < f.length; i += 3) { r += f[i]; g += f[i + 1]; b += f[i + 2]; } const n = f.length / 3; r /= n; g /= n; b /= n; const y = 0.299 * r + 0.587 * g + 0.114 * b; return { y, u: (b - y) * 0.565, v: (r - y) * 0.713 }; };

/** What the two sides of one cut have to do with each other. */
export function compareSides({ before, after }) {
  if (before.length < 2 || after.length < 2) return null;
  const a = before.map(grey), b = after.map(grey), last = colour(before.at(-1)), next = colour(after[0]);
  const moves = side => side.slice(1).map((f, i) => drift(side[i], f)), left = moves(a), right = moves(b);
  const steady = list => { const m = median(list); return Math.abs(m) >= 1 && list.filter(v => Math.sign(v) === Math.sign(m)).length >= list.length * 0.75 ? m : 0; };
  return { alike: r2(sameView(a.at(-1), b[0])), brightness: Math.round(next.y - last.y), tint: Math.round(Math.hypot(next.u - last.u, next.v - last.v)), moveBefore: steady(left), moveAfter: steady(right) };
}

/** rows = layout(clips) (timeline seconds); sides = framesAroundCuts for the hard cuts `at` (indexes of the shot after the cut). */
export function continuityIssues(rows, at, sides, { allowJumpCuts = false } = {}) {
  const issues = [], measured = [];
  at.forEach((k, i) => {
    const m = compareSides(sides.get(i)); if (!m) return; const row = rows[k], prev = rows[k - 1], time = r2(row.timelineStart), name = `the cut to shot ${k + 1}`;
    measured.push({ shot: k + 1, time, ...m });
    const runsOn = prev.sourceIndex === row.sourceIndex && Math.abs(row.start - prev.end) < 0.05;
    if (m.alike > 0.6 && !runsOn && (Math.abs(m.brightness) >= 22 || m.tint >= 12)) {
      issues.push({ severity: 'tip', code: 'COLOR_JUMP', time, message: `At ${name} the same view changes colour: ${Math.abs(m.brightness) >= 22 ? `${Math.abs(m.brightness)} levels ${m.brightness > 0 ? 'brighter' : 'darker'} (of 255)` : `the tint shifts by ${m.tint}`}.`, measured: m, fix: { tool: 'studio_color_match', label: 'Match the colour of the shots', note: `Match shot ${k + 1} to shot ${k}.` } });
    } else if (m.alike > 0.9 && !runsOn && !allowJumpCuts && !(prev.sourceIndex === row.sourceIndex && Math.abs(row.start - prev.end) < 2)) {
      const zoom = r2(Math.min(2, (row.zoom ?? 1) + 0.18));
      issues.push({ severity: 'tip', code: 'SAME_VIEW_CUT', time, message: `At ${name} the picture hops: both sides show almost the same view (${Math.round(m.alike * 100)} % alike).`, measured: m,
        ...(row.locked ? {} : { fix: { label: `Shot ${k + 1} a little closer`, creative: true, operations: [{ op: 'set', clip: row.id, framing: 'fill', zoom, ...(row.zoomEnd !== undefined ? { zoomEnd: r2(Math.min(2, row.zoomEnd + 0.18)) } : {}) }] } }) });
    }
    if (m.moveBefore * m.moveAfter < 0) issues.push({ severity: 'tip', code: 'DIRECTION_CHANGE', time, message: `At ${name} the movement turns around: the picture runs to the ${m.moveBefore > 0 ? 'right' : 'left'} and then to the ${m.moveAfter > 0 ? 'right' : 'left'}.`, measured: m });
  });
  return { issues, measured };
}
