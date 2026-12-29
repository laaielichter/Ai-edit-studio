// 0.20: an edit inside an edit, HDR footage, drawn masks that move, thumbnails with the colour of the edit.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aes-nest-'));
process.env.GAME_TRAILER_STUDIO_DATA_ROOT = path.join(root, 'data');
process.env.GAME_TRAILER_STUDIO_ALLOW_CUSTOM_DRIVE = '1';
process.env.GAME_TRAILER_STUDIO_SOFTWARE = '1';
await fs.mkdir(path.join(root, 'data'), { recursive: true });
const E = await import('../public/effects.js');
const { hdrToSdr } = await import('../public/hdr.js');
const { layout, totalDuration } = await import('../public/edit-ops.js');
const { shotRange, splitForNest, unpackNest, nestedWords, nestSize, pointsAtPicture } = await import('../src/nest.mjs');
const { hdrKind, refuseUnreadableHdr } = await import('../src/hdr.mjs');
const studio = await import('../src/studio.mjs');
const { NL } = await import('../public/i18n.js');
const { findFfmpegTools } = await import('../src/ffmpeg.mjs');
const tools = (() => { try { return findFfmpegTools(); } catch { return {}; } })();
const skip = tools.ffmpeg ? false : 'FFmpeg is not installed';
const run = args => { const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; };
after(() => fs.rm(root, { recursive: true, force: true }).catch(() => {}));

const near = (a, b, d, message) => assert.ok(Math.abs(a - b) <= d, `${message ?? ''} ${a} is not within ${d} of ${b}`);
const file = name => path.join(root, name);
const solid = (name, color, seconds, extra = []) => run(['-f', 'lavfi', '-i', `color=${color}:s=320x180:r=30:d=${seconds}`, '-f', 'lavfi', '-i', `sine=440:d=${seconds}`, '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', ...extra, file(name)]);
/** The colour in a corner box of a frame, as [r, g, b]. */
const colour = (video, second, crop = '40:40:140:70') => { const b = run([...(second ? ['-ss', String(second)] : []), '-i', video, '-frames:v', '1', '-vf', `scale=320:180,crop=${crop},scale=1:1:flags=area,format=rgb24`, '-f', 'rawvideo', '-']); return [b[0], b[1], b[2]]; };
const done = async id => { const { project } = await studio.waitProject(id, { timeoutSeconds: 200 }); return project; };
const ready = async id => { const p = await done(id); assert.equal(p.status, 'ready', `${p.message} ${p.errorDetail ?? ''}`); return p; };
const revision = async id => (await studio.getProject(id)).revision;
const render = async (id, request = {}) => { await studio.exportProject(id, { revision: await revision(id), preview: true, ...request }); return (await ready(id)).exports.at(-1).output; };
const plain = { title: '', endTitle: '', label: '', fadeIn: 0, fadeOut: 0, allowJumpCuts: true };

const state = () => ({
  clips: [
    { id: 'a', sourceIndex: 0, start: 0, end: 2, speed: 1, gain: 1 },
    { id: 'b', sourceIndex: 1, start: 1, end: 3, speed: 1, gain: 1, transition: 'fade', transitionSeconds: 0.5 },
    { id: 'c', sourceIndex: 2, start: 0, end: 2, speed: 2, gain: 1, audioShift: 0 },
    { id: 'd', sourceIndex: 0, start: 2.5, end: 4, speed: 1, gain: 1, transition: 'fade', transitionSeconds: 1 },
  ],
  options: { texts: [], captions: [{ sourceIndex: 1, start: 1.5, end: 2.5, text: 'hi' }], sections: [{ name: 'Start', clip: 'a' }, { name: 'Middle', clip: 'b' }],
    effects: [{ id: 'e1', type: 'bw', clip: 'c' }, { id: 'e2', type: 'blur', at: 0, end: 5 }], tracks: [{ id: 't1', sourceIndex: 2 }], bleeps: [{ sourceIndex: 1, start: 1, end: 1.2 }] },
});

test('nesting keeps the length and sends along what belongs to the footage', () => {
  const s = state(), before = totalDuration(s.clips);
  assert.deepEqual(shotRange(s.clips, ['c', 'b']), [1, 2]);
  assert.throws(() => shotRange(s.clips, ['a', 'c']), /next to each other/);
  assert.throws(() => shotRange(s.clips, ['x']), /no shot x/);
  const split = splitForNest(s, 1, 2), { child, parent } = split;
  near(split.duration, totalDuration(child.clips), 1e-3);
  near(totalDuration(parent.clips.map(c => (c.id === parent.clip.id ? { ...c, sourceIndex: 3 } : c))), before, 1e-3, 'timeline length');
  assert.equal(parent.clip.transition, 'fade'); assert.equal(child.clips[0].transition, undefined);
  // The dissolve into d was cut to half of the short shot c; that stays, though its neighbour is long now.
  assert.equal(parent.clips.at(-1).transitionSeconds, 0.5);
  assert.deepEqual(child.clips.map(c => c.sourceIndex), [0, 1]); assert.deepEqual(split.used, [1, 2]);
  assert.deepEqual(child.options.effects.map(e => e.id), ['e1']); assert.deepEqual(parent.effects.map(e => e.id), ['e2']);
  assert.equal(child.options.tracks[0].sourceIndex, 1); assert.equal(child.options.bleeps[0].sourceIndex, 0);
  assert.deepEqual(parent.captions, [{ start: 0.5, end: 1.5, text: 'hi' }]);
  assert.equal(parent.sections[1].clip, parent.clip.id);
  s.clips[2].locked = true; assert.throws(() => splitForNest(s, 1, 2), e => e.code === 'SHOT_PROTECTED');
});

test('taking apart gives the shots back; words follow the inner timeline', () => {
  const s = state(), { child, parent } = splitForNest(s, 1, 2);
  const clips = parent.clips.map(c => (c.id === parent.clip.id ? { ...c, sourceIndex: 3 } : c));
  const back = unpackNest({ clips, options: {} }, 1, { clips: child.clips, options: child.options }, i => [1, 2][i]);
  assert.deepEqual(layout(back.clips).map(r => [r.id, r.sourceIndex, r.start, r.end, Math.round(r.timelineStart * 1000)]), layout(s.clips).map(r => [r.id, r.sourceIndex, r.start, r.end, Math.round(r.timelineStart * 1000)]));
  assert.deepEqual(back.add.effects.map(e => [e.id, e.clip]), [['e1', 'c']]); assert.deepEqual(back.warnings, []);
  assert.throws(() => unpackNest({ clips: clips.map(c => ({ ...c, speed: 2 })), options: {} }, 1, { clips: child.clips, options: {} }, i => i), /own speed/);
  assert.deepEqual(nestedWords(child.clips, { 0: { words: [{ start: 0.2, end: 0.5, text: 'cut' }, { start: 1.5, end: 2, text: 'kept' }] }, 1: { words: [{ start: 1, end: 1.4, text: 'fast' }] } }),
    [{ start: 0.5, end: 1, text: 'kept' }, { start: 2.5, end: 2.7, text: 'fast' }]);
  assert.equal(nestSize(1280, 720), '1920x1080'); assert.equal(nestSize(720, 1280), '1080x1920'); assert.equal(nestSize(3840, 2160), '3840x2160');
  assert.equal(pointsAtPicture({ effects: [{ type: 'bw' }] }), false); assert.equal(pointsAtPicture({ regions: [{}] }), true);
});

test('a nested edit renders as before, follows changes, is framed per format and refuses loops', { skip, timeout: 240_000 }, async () => {
  solid('red.mp4', 'red', 4); solid('blue.mp4', 'blue', 4);
  // Green on the left, white on the right: a 9:16 crop shows which side the shot was framed on.
  run(['-f', 'lavfi', '-i', 'color=0x00ff00:s=320x180:r=30:d=4,drawbox=x=160:y=0:w=160:h=180:c=white:t=fill', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-pix_fmt', 'yuv420p', file('two.mp4')]);
  const { id } = await studio.createProject({ name: 'Outer', inputs: ['red.mp4', 'two.mp4', 'blue.mp4'].map(file) });
  await studio.editProject(id, { revision: 1, operations: [{ op: 'replace', clips: [
    { id: 'r1', sourceIndex: 0, start: 0, end: 1 }, { id: 'g1', sourceIndex: 1, start: 0, end: 1.5, framing: 'fill', focusX: 0 }, { id: 'b1', sourceIndex: 2, start: 0, end: 1 }, { id: 'r2', sourceIndex: 0, start: 2, end: 3 }] }, { op: 'set_options', options: plain }] });
  await studio.importTranscript(id, { revision: await revision(id), sourceIndex: 1, words: [{ start: 0.4, end: 0.9, text: 'hello' }], captions: true });
  await assert.rejects(studio.nestProject(id, { action: 'nest', clips: ['g1', 'b1'] }), /revision is required/);
  const plan = await studio.nestProject(id, { action: 'nest', clips: ['g1', 'b1'], dryRun: true });
  assert.equal(plan.duration, 2.5); assert.equal(plan.revision, await revision(id));
  const { nested } = await studio.nestProject(id, { action: 'nest', clips: ['g1', 'b1'], revision: await revision(id), name: 'Middle' });
  let p = await ready(id);
  assert.deepEqual(p.plan.clips.map(c => c.id), ['r1', nested.clip, 'r2']); near(p.plan.actualDuration, 4.5, 0.01);
  assert.deepEqual(p.options.captions.map(c => [c.sourceIndex, c.text]), [[3, 'hello']]);

  const upright = await render(id, { previewFormat: 'vertical' });
  const [r, g, b] = colour(upright, 1.4); assert.ok(g > 200 && r < 60 && b < 60, `the shot inside keeps its own 9:16 framing: ${[r, g, b]}`);
  const copy = await studio.duplicateProject(id);
  // Change the inside: the next render of the outside shows it, without another call.
  await studio.editProject(nested.projectId, { revision: 1, operations: [{ op: 'set', clip: 'b1', saturation: 0 }] });
  assert.equal((await studio.nestProject(id, { action: 'list' })).nested[0].state, 'changed');
  const wide = await render(id), grey = colour(wide, 3); assert.ok(Math.max(...grey) - Math.min(...grey) < 12, `grey now: ${grey}`);
  assert.equal((await studio.nestProject(id, { action: 'list' })).nested[0].state, 'current');

  assert.equal((await studio.mergeProject(id, { from: copy.id, dryRun: true })).taken.sources, 0, 'the same nested edit in a copy is one source, whatever its last render');

  await assert.rejects(studio.nestProject(nested.projectId, { action: 'insert', from: id, revision: 2 }), e => e.code === 'NEST_LOOP');
  // Shorter inside: a render says so instead of changing the edit; update fits the clip.
  await studio.editProject(nested.projectId, { revision: 2, operations: [{ op: 'delete', clip: 'b1' }] });
  await studio.exportProject(id, { revision: await revision(id), preview: true });
  p = await done(id); assert.equal(p.errorCode, 'NESTED_SHORTER');
  await studio.nestProject(id, { action: 'update', revision: await revision(id) });
  p = await ready(id); near(p.plan.actualDuration, 3.5, 0.02);
  const apart = await studio.nestProject(id, { action: 'unnest', revision: await revision(id) });
  assert.deepEqual(apart.project.plan.clips.map(c => [c.id, c.sourceIndex]), [['r1', 0], ['g1', 1], ['r2', 0]]);
});

test('HDR footage: read from the file, and turned into the right picture', { skip, timeout: 120_000 }, async () => {
  assert.equal(hdrKind({ colorTransfer: 'arib-std-b67' }), 'hlg'); assert.equal(hdrKind({ colorTransfer: 'smpte2084' }), 'pq'); assert.equal(hdrKind({ colorTransfer: 'bt709' }), null);
  assert.throws(() => refuseUnreadableHdr({ dolbyVision: 5 }, 'x.mov'), e => e.code === 'HDR_NOT_SUPPORTED'); refuseUnreadableHdr({ dolbyVision: 8 }, 'x.mov');
  for (const kind of ['hlg', 'pq']) {
    let last = -1; for (let v = 0; v <= 1.0001; v += 0.05) { const [r, g, b] = hdrToSdr(kind, v, v, v); near(r, g, 0.01); near(g, b, 0.01); assert.ok(r >= last - 1e-9 && r <= 1, `${kind} ${v}`); last = r; }
    near(hdrToSdr(kind, 0, 0, 0)[0], 0, 0.02);
  }
  // Reference white (75 % HLG, 58 % PQ) is 203 nits in both: the same bright grey, below white.
  const [h] = hdrToSdr('hlg', 0.75, 0.75, 0.75), [q] = hdrToSdr('pq', 0.581, 0.581, 0.581); near(h, q, 0.02); assert.ok(h > 0.8 && h < 0.97, `${h}`);
  // The tags sit on the pictures: FFmpeg 8 takes them from there and ignores the options of the encoder.
  solid('hlg.mp4', '0xbfbfbf', 2, ['-vf', 'format=yuv420p,setparams=range=tv:color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc']);
  const project = await studio.createProject({ name: 'HDR', inputs: [file('hlg.mp4')] });
  assert.equal(project.sources[0].hdr, 'hlg');
  await studio.editProject(project.id, { revision: 1, operations: [{ op: 'replace', clips: [{ sourceIndex: 0, start: 0, end: 1.5 }] }, { op: 'set_options', options: plain }] });
  const seen = colour(await render(project.id), 0.7); for (const v of seen) near(v, h * 255, 6, 'rendered grey');
});

test('a drawn mask moves from point to point, with the ease of the layer', () => {
  const e = E.normalizeEffect({ type: 'blur', at: 0, end: 4, ease: 'linear', mask: { shape: 'rect', keys: [[0, 0, 0, 0.2, 0.2], [4, 0.8, 0.4, 0.2, 0.4]] } });
  const half = E.maskBoxAt(e.mask, 2, 'linear'); near(half.x, 0.4, 1e-6); near(half.y, 0.2, 1e-6); near(half.h, 0.3, 1e-6);
  assert.equal(E.maskBoxAt(e.mask, 3.9, 'hold').x, 0); assert.equal(E.maskBoxAt(e.mask, 9, 'linear').x, 0.8);
  assert.throws(() => E.normalizeEffect({ type: 'blur', mask: { shape: 'polygon', points: [[0, 0], [1, 0], [1, 1]], keys: [[0, 0, 0, 1, 1]] } }));
});

test('thumbnails carry the colour of the edit', { skip, timeout: 120_000 }, async () => {
  solid('orange.mp4', '0xff8800', 4);
  const { id } = await studio.createProject({ name: 'Thumb', inputs: [file('orange.mp4')] });
  await studio.editProject(id, { revision: 1, operations: [{ op: 'replace', clips: [{ id: 'o1', sourceIndex: 0, start: 0, end: 3 }] }, { op: 'set_options', options: plain }, { op: 'add_effect', effect: { type: 'bw', clip: 'o1' } }] });
  const pack = await studio.publishPack(id, { revision: await revision(id), platforms: ['youtube'], thumbnails: 1 });
  const still = (pack.files ?? pack.pack?.files ?? pack.manifest?.files).find(f => f.kind === 'still'), [r, g, b] = colour(still.file, 0);
  assert.ok(Math.max(r, g, b) - Math.min(r, g, b) < 14, `black and white: ${[r, g, b]}`);
});

test('the nesting panel speaks Dutch', async () => {
  const html = await fs.readFile(new URL('../public/index.html', import.meta.url), 'utf8');
  for (const line of ['Edit in an edit', 'Nest selected shots', 'Open nested edit', 'Take apart', 'Put in at playhead']) { assert.ok(html.includes(line), line); assert.ok(NL[line], line); }
});
