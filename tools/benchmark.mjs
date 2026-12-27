// Reproducible measurements of the engine: node tools/benchmark.mjs [--quick] [--out file.json]
// Makes its own test footage, works in a temporary data folder and measures through the same HTTP door agents use.
// Nothing here is estimated: a case that cannot run on this computer is listed as "not run" with the reason.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), quick = process.argv.includes('--quick');
const outFile = process.argv.includes('--out') ? path.resolve(process.argv[process.argv.indexOf('--out') + 1]) : null;
const dir = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'aes-bench-'))), port = 33000 + Math.floor(Math.random() * 900);
Object.assign(process.env, { GAME_TRAILER_STUDIO_DATA_ROOT: path.join(dir, 'data'), GAME_TRAILER_STUDIO_ALLOW_CUSTOM_DRIVE: '1', GAME_TRAILER_STUDIO_PORT: String(port) });
await fs.mkdir(process.env.GAME_TRAILER_STUDIO_DATA_ROOT, { recursive: true });
const { findFfmpegTools, inspectFfmpeg, HARDWARE_ENCODERS } = await import('../src/ffmpeg.mjs');
const { agentTools, toolsForProfile, compactProject, STUDIO_VERSION } = await import('../src/agent-tools.mjs');
const tools = findFfmpegTools(), sleep = ms => new Promise(r => setTimeout(r, ms)), r2 = n => Math.round(n * 100) / 100;
const ff = args => { const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 30 }); if (r.status !== 0) throw new Error(String(r.stderr).slice(-600)); return r.stdout; };
const results = [], notRun = [];
const add = (group, name, value, unit, extra = {}) => { results.push({ group, name, value, unit, ...extra }); console.log(`${group.padEnd(12)} ${name.padEnd(62)} ${value} ${unit}${extra.note ? `  (${extra.note})` : ''}`); };
const skip = (group, name, reason) => { notRun.push({ group, name, reason }); console.log(`${group.padEnd(12)} ${name.padEnd(62)} NOT RUN: ${reason}`); };
const stats = list => { const s = [...list].sort((a, b) => a - b); return { median: r2(s[Math.floor(s.length / 2)]), p95: r2(s[Math.min(s.length - 1, Math.floor(s.length * 0.95))]), runs: s.length }; };

let server;
async function start() {
  const t = performance.now();
  server = spawn(process.execPath, ['server.mjs'], { cwd: ROOT, stdio: 'ignore', env: process.env });
  for (;;) { try { if ((await fetch(`http://127.0.0.1:${port}/api/health`)).ok) return performance.now() - t; } catch { /* not up yet */ } await sleep(10); }
}
const stop = async () => { if (server?.exitCode === null) { const gone = once(server, 'exit'); server.kill(); await gone; } };
async function tool(name, args) {
  const r = await fetch(`http://127.0.0.1:${port}/api/agent/tools/studio_${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Studio-Client': 'benchmark', Connection: 'close' }, body: JSON.stringify(args) });
  const data = await r.json(); if (!r.ok) throw new Error(`${name}: ${data.error?.code} ${data.error?.message}`); return data.result;
}
const wait = async projectId => { for (;;) { const w = await tool('wait', { projectId, timeoutSeconds: 280 }); if (!w.timedOut) { if (['failed', 'interrupted'].includes(w.project.status)) throw new Error(w.project.message); return w.project; } } };
/** Highest resident memory of the server and its FFmpeg processes together, sampled while `task` runs (Linux only). */
async function withMemory(task) {
  let peak = 0, on = process.platform === 'linux';
  const sample = async () => { while (on) {
    let total = 0; const pids = [server.pid];
    for (const p of pids) { try { total += Number((await fs.readFile(`/proc/${p}/status`, 'utf8')).match(/VmRSS:\s+(\d+)/)?.[1] ?? 0); for (const c of (await fs.readFile(`/proc/${p}/task/${p}/children`, 'utf8')).trim().split(/\s+/).filter(Boolean)) pids.push(Number(c)); } catch { /* gone */ } }
    peak = Math.max(peak, total); await sleep(100); } };
  const s = sample(); try { const value = await task(); return { value, peakMiB: process.platform === 'linux' ? Math.round(peak / 1024) : null }; } finally { on = false; await s; }
}
const footage = (name, w, h, fps, seconds, extra = []) => { const file = path.join(dir, name); ff(['-f', 'lavfi', '-i', `testsrc2=s=${w}x${h}:r=${fps}:d=${seconds}`, '-f', 'lavfi', '-i', `sine=frequency=220:duration=${seconds}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-g', String(fps), '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', ...extra, file]); return file; };
const make = async (name, inputs, clips, options = {}) => { const { project } = await tool('create', { name, inputs, options: { fadeIn: 0, fadeOut: 0, ...options } }); return clips ? (await tool('update', { projectId: project.id, revision: project.revision, clips })).project : project; };

/** Video whose every frame carries its own number as 14 black/white blocks, plus a click in the sound every second. */
async function numbered(file, seconds, fps = 30) {
  const W = 448, H = 252, raw = spawn(tools.ffmpeg, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${W}x${H}`, '-r', String(fps), '-i', 'pipe:0', '-f', 'lavfi', '-i', `aevalsrc='if(lt(mod(t,1),0.02),0.9*sin(2*PI*1000*t),0)':s=48000:d=${seconds}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', file], { stdio: ['pipe', 'ignore', 'inherit'] });
  for (let n = 0; n < seconds * fps; n++) {
    const f = Buffer.alloc(W * H, 60);
    for (let b = 0; b < 14; b++) for (let y = 90; y < 162; y++) f.fill((n >> b) & 1 ? 235 : 16, y * W + b * 32, y * W + (b + 1) * 32);
    if (n % fps === 0) f.fill(235, 0, W * 60); // a flash together with the click
    if (!raw.stdin.write(f)) await once(raw.stdin, 'drain');
  }
  raw.stdin.end(); await once(raw, 'close');
}
/** Read the frame numbers (and flashes) back from a render. */
function numbersOf(file) {
  const W = 448, H = 252, raw = ff(['-i', file, '-vf', `scale=${W}:${H}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-']), out = [];
  for (let o = 0; o + W * H <= raw.length; o += W * H) { let n = 0; for (let b = 0; b < 14; b++) if (raw[o + 126 * W + b * 32 + 16] > 125) n |= 1 << b; out.push({ n, flash: raw[o + 30 * W + 220] > 150 }); }
  return out;
}

try {
  const info = await inspectFfmpeg({ smokeTest: true });
  const machine = { cpu: os.cpus()[0]?.model.trim(), cores: os.cpus().length, ramGiB: Math.round(os.totalmem() / 1024 ** 3), os: `${os.type()} ${os.arch()}`, node: process.version, ffmpeg: info.version, encoder: HARDWARE_ENCODERS[info.encoder]?.name ?? 'libx264 (software)' };
  console.log(`AI Edit Studio ${STUDIO_VERSION} · ${JSON.stringify(machine)}\n`);

  // --- start
  const starts = []; for (let i = 0; i < 5; i++) { starts.push(await start()); await stop(); }
  await start(); const s = stats(starts); add('start', 'server ready after launch, median of 5', s.median, 'ms', { p95: s.p95 });

  // --- import, analysis, first preview, render
  const cases = [['1080p60 gameplay', 1920, 1080, 60, quick ? 6 : 20], ...(quick ? [] : [['4K60 gameplay', 3840, 2160, 60, 8]])];
  for (const [name, w, h, fps, seconds] of cases) {
    const file = footage(`${h}.mp4`, w, h, fps, seconds);
    let t = performance.now(); const p = await make(name, [file], [0, 1, 2].map(i => ({ sourceIndex: 0, start: r2(i * seconds / 3), end: r2((i + 1) * seconds / 3 - 0.2) })), { masterFormat: h > 1080 ? 'uhd' : 'landscape' });
    add('import', `${name}, ${seconds} s: project with 3 shots`, r2(performance.now() - t), 'ms');
    await tool('render', { projectId: p.id, revision: p.revision, preview: true }); await wait(p.id);
    add('preview', `${name}: from "create" to a finished rendered preview`, r2((performance.now() - t) / 1000), 's', { note: `${r2(p.duration)} s of edit` });
    t = performance.now(); await tool('analyze', { projectId: p.id, revision: p.revision }); const a = await wait(p.id);
    add('analysis', `${name}: scenes, motion and sound`, r2((performance.now() - t) / 1000), 's', { note: `${r2(seconds / ((performance.now() - t) / 1000))}x real time` });
    const back = await tool('restore', { projectId: p.id, revision: a.revision, toRevision: p.revision });
    const format = h > 1080 ? 'uhd' : 'landscape'; t = performance.now();
    const { peakMiB } = await withMemory(async () => { await tool('render', { projectId: p.id, revision: back.project.revision, formats: [format] }); await wait(p.id); });
    const took = (performance.now() - t) / 1000; add('render', `${name} → ${format} (${h > 1080 ? '2160p60' : '1080p60'})`, r2(took), 's', { note: `${r2(p.duration / took)}x real time` });
    if (peakMiB) add('memory', `${name}: server + FFmpeg, highest during that render`, peakMiB, 'MiB');
    await fs.rm(file, { force: true });
  }
  if (quick) skip('render', '4K60 gameplay', '--quick');
  if (info.encoder === 'libx264') skip('render', 'encoding on a graphics card', info.capabilities.nvencReady ? 'software encoding was chosen' : `no NVIDIA encoder here: ${String(info.nvencError ?? '').split('\n')[0].slice(0, 120)}`);
  skip('render', 'decoding on a graphics card', 'the renderer decodes on the processor');

  // --- frame accuracy, drift and sync through many cuts
  const coded = path.join(dir, 'coded.mp4'), shots = quick ? 40 : 200; await numbered(coded, quick ? 120 : 420);
  const clips = Array.from({ length: shots }, (_, i) => { const start = (i * 61 + 7) / 30, frames = 17 + (i * 7) % 29; return { sourceIndex: 0, start: Math.round(start * 1000) / 1000, end: Math.round((start + frames / 30) * 1000) / 1000 }; });
  const long = await make(`${shots} shots`, [coded], clips, { loudnessTarget: 'off' });
  let t = performance.now(); await tool('render', { projectId: long.id, revision: long.revision, preview: true }); const rendered = (await wait(long.id)).exports.at(-1); add('render', `${shots} shots, 720p30 preview`, r2((performance.now() - t) / 1000), 's', { note: `${r2(long.duration / ((performance.now() - t) / 1000))}x real time` });
  const seen = numbersOf(rendered.output); let wrong = 0, worst = 0, at = 0, cursor = 0; const flashes = [];
  for (const c of clips) { const first = Math.round(c.start * 30), from = Math.round(at * 30); at += c.end - c.start; const to = Math.round(at * 30); for (let k = from; k < to; k++) { const off = Math.abs((seen[k]?.n ?? 1e6) - (first + k - from)); if (off) wrong++; worst = Math.max(worst, off); } cursor = to; }
  add('precision', `${shots} cuts: frames that are not the planned source frame`, wrong, `of ${cursor}`, { note: `largest error ${worst} frame(s)` });
  add('precision', `${shots} cuts: length of the file against the plan`, r2((seen.length - at * 30)), 'frames');
  seen.forEach((f, k) => { if (f.flash && !seen[k - 1]?.flash) flashes.push(k / 30); });
  const pcm = ff(['-i', rendered.output, '-vn', '-ac', '1', '-ar', '48000', '-f', 's16le', '-']), clicks = []; { let quiet = 0; for (let i = 0; i + 1 < pcm.length; i += 2) { const v = Math.abs(pcm.readInt16LE(i)); if (v > 2500) { if (quiet > 4800) clicks.push(i / 2 / 48000); quiet = 0; } else quiet++; } }
  const offsets = flashes.map(f => { const c = clicks.reduce((b, x) => (Math.abs(x - f) < Math.abs(b - f) ? x : b), Infinity); return (c - f) * 1000; }).filter(x => Math.abs(x) < 200), o = stats(offsets.map(Math.abs));
  add('sync', `sound against picture at ${offsets.length} flashes, median`, o.median, 'ms', { note: `p95 ${o.p95} ms; one frame is 33.3 ms` });
  const third = Math.floor(offsets.length / 3), mean = l => l.reduce((x, y) => x + y, 0) / l.length; add('sync', 'drift: last third minus first third of the edit', r2(mean(offsets.slice(-third)) - mean(offsets.slice(0, third))), 'ms');

  // --- editing
  const times = async (n, call) => { const list = []; for (let i = 0; i < n; i++) { const b = performance.now(); await call(i); list.push(performance.now() - b); } return stats(list); };
  const id = (await tool('timeline', { projectId: long.id, limit: 200 })).timeline.clips?.[5]?.id; let rev = long.revision;
  const change = await times(20, async i => { const r = await tool('edit', { projectId: long.id, revision: rev, operations: [{ op: 'trim', clip: id, endDelta: i % 2 ? 0.05 : -0.05 }] }); rev = r.project.revision; });
  add('editing', `${shots} shots: one trim, saved as a revision, median of 20`, change.median, 'ms', { p95: change.p95 });
  const dry = await times(20, () => tool('edit', { projectId: long.id, revision: rev, dryRun: true, operations: [{ op: 'move', clip: id, to: 9 }] })); add('editing', `${shots} shots: dry run with full timeline and review, median of 20`, dry.median, 'ms', { p95: dry.p95 });

  // --- other editors
  t = performance.now(); const exported = await tool('export_timeline', { projectId: long.id, format: 'fcpxml' }); const exportMs = performance.now() - t; t = performance.now();
  const imported = await tool('import_timeline', { file: (exported.timelineExport ?? exported).file }); add('interchange', `${shots} shots: FCPXML out and back in as a new project`, r2(exportMs + performance.now() - t), 'ms', { note: `${imported.import.shots} shots, length differs ${r2(Math.abs(imported.import.duration - (await tool('get', { projectId: long.id, view: 'summary' })).project.duration) * 1000)} ms` });

  // --- stop and resume
  t = performance.now(); const p5 = await make('stop', [coded], [{ sourceIndex: 0, start: 0, end: quick ? 60 : 200 }]); await tool('render', { projectId: p5.id, revision: p5.revision, formats: ['landscape'] }); await sleep(2500);
  t = performance.now(); await tool('queue', { action: 'stop', projectId: p5.id }); add('recovery', 'stop a running render: from the call until the engine is free', r2(performance.now() - t), 'ms');
  await tool('render', { projectId: p5.id, revision: p5.revision, formats: ['hd'] }); await sleep(1500); server.kill('SIGKILL'); await once(server, 'exit'); t = performance.now(); await start();
  const after = (await tool('get', { projectId: p5.id, view: 'summary' })).project; await tool('queue', { action: 'resume', projectId: p5.id }); add('recovery', 'server killed during a render: restarted and rendering again', r2(performance.now() - t), 'ms', { note: `status after restart: ${after.status}` }); await tool('queue', { action: 'stop', projectId: p5.id });

  // --- following a subject
  const moving = path.join(dir, 'moving.mp4'), px = u => [200 + 90 * u + 50 * Math.sin(2 * u), 280 + 90 * Math.sin(1.3 * u)];
  ff(['-f', 'lavfi', '-i', 'mandelbrot=s=1280x720:r=30:maxiter=80', '-f', 'lavfi', '-i', 'color=c=white:s=120x80:r=30,drawbox=x=12:y=10:w=26:h=26:color=black:t=fill,drawbox=x=70:y=44:w=38:h=24:color=gray:t=fill', '-filter_complex', "[0][1]overlay=x='200+90*t+50*sin(2*t)':y='280+90*sin(1.3*t)'[v]", '-map', '[v]', '-t', '10', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', moving]);
  const p6 = await make('track', [moving], [{ sourceIndex: 0, start: 0, end: 9.5 }]), [x, y] = px(3); t = performance.now();
  const tr = await tool('track_subject', { projectId: p6.id, revision: p6.revision, sourceIndex: 0, time: 3, x: x / 1280, y: y / 720, w: 120 / 1280, h: 80 / 720 }); add('tracking', '10 s of 720p, one subject', r2(performance.now() - t), 'ms', { note: `confidence ${tr.confidence}` });
  const { interpolateKeys } = await import('../public/edit-ops.js'), track = (await tool('get', { projectId: p6.id })).project.options.tracks[0], miss = []; for (let u = 0.2; u < 9.4; u += 0.1) { const [, a, b, w, h] = interpolateKeys(track.keys, u), [c, d] = px(u); miss.push(Math.hypot((a + w / 2) * 1280 - c - 60, (b + h / 2) * 720 - d - 40)); } const m = stats(miss); add('tracking', 'distance to the real middle of the subject, median', m.median, 'px', { note: `p95 ${m.p95} px in a 1280 px wide picture` });

  // --- long recordings
  if (quick) skip('long', '60-minute podcast, two-camera sync', '--quick');
  else {
    const talk = path.join(dir, 'talk.mp4'); ff(['-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=25:d=20', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', path.join(dir, 'loop.mp4')]);
    ff(['-stream_loop', '-1', '-i', path.join(dir, 'loop.mp4'), '-f', 'lavfi', '-i', "aevalsrc='(random(0)-0.5)*0.4*gt(sin(t*0.9)+sin(t*0.37),0)':s=48000:d=3600", '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-t', '3600', talk]);
    const pod = await make('podcast', [talk]); t = performance.now(); const mem = await withMemory(async () => { await tool('analyze', { projectId: pod.id, revision: pod.revision }); await wait(pod.id); }); add('long', '60-minute recording (360p): full analysis', r2((performance.now() - t) / 1000), 's', { note: mem.peakMiB ? `at most ${mem.peakMiB} MiB` : '' });
    const camB = path.join(dir, 'camB.mp4'); ff(['-ss', '12.34', '-t', '300', '-i', talk, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', camB]); const camA = path.join(dir, 'camA.mp4'); ff(['-t', '320', '-i', talk, '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', camA]);
    const mc = await make('multicam', [camA, camB]); t = performance.now(); const sync = await tool('sync', { projectId: mc.id }), found = (sync.sync ?? sync).sources[1].offset; add('long', 'two cameras of 5 minutes, synchronised by sound', r2((performance.now() - t) / 1000), 's', { note: `offset ${found} s, really 12.34 s` });
  }

  // --- what an agent pays
  const bytes = v => JSON.stringify(v).length; add('agent', `full tool list (${agentTools.length} tools)`, bytes(agentTools), 'bytes', { note: `about ${Math.round(bytes(agentTools) / 4 / 100) / 10}k tokens at 4 bytes per token` });
  add('agent', `core tool list (AI_EDIT_STUDIO_TOOLS=core, ${toolsForProfile('core').length} tools)`, bytes(toolsForProfile('core')), 'bytes', { note: `about ${Math.round(bytes(toolsForProfile('core')) / 4 / 100) / 10}k tokens` });
  const full = (await tool('get', { projectId: long.id })).project; add('agent', `answer of studio_edit for ${shots} shots`, bytes(compactProject(full)), 'bytes', { note: `the whole project is ${bytes(full)}` });
  add('agent', 'calls from raw footage to checked file (create, auto_edit, wait, check)', 4, 'calls', { note: 'plus one wait per 280 s of rendering' });

  const report = { schemaVersion: 1, version: STUDIO_VERSION, at: new Date().toISOString(), quick, machine, results, notRun };
  if (outFile) { await fs.writeFile(outFile, `${JSON.stringify(report, null, 2)}\n`); console.log(`\nWritten to ${outFile}`); }
} finally { await stop().catch(() => {}); await fs.rm(dir, { recursive: true, force: true }).catch(() => {}); }
