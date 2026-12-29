// 0.19: effect layers, masks, pro colour, volume points, free layers, frames of the edit, effects in stories.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aes-effects-'));
process.env.GAME_TRAILER_STUDIO_DATA_ROOT = root;
process.env.GAME_TRAILER_STUDIO_ALLOW_CUSTOM_DRIVE = '1';
process.env.GAME_TRAILER_STUDIO_SOFTWARE = '1';
const E = await import('../public/effects.js');
const { applyOperations, layerAt, layout, normalizeOverlay, volumeAt } = await import('../public/edit-ops.js');
const { activeSpans } = await import('../src/effects.mjs');
const { mergeEdits } = await import('../src/merge.mjs');
const { compileStory, STORY_GUIDE } = await import('../src/story.mjs');
const { renderTrailer } = await import('../src/render.mjs');
const { normalizeOptions, validateClips } = await import('../src/editing.mjs');
const { NL } = await import('../public/i18n.js');
const studio = await import('../src/studio.mjs');
const { callAgentTool } = await import('../src/agent-tools.mjs');
const { findFfmpegTools } = await import('../src/ffmpeg.mjs');
const tools = (() => { try { return findFfmpegTools(); } catch { return {}; } })();
const skip = tools.ffmpeg ? false : 'FFmpeg is not installed';
const run = args => { const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; };
after(() => fs.rm(root, { recursive: true, force: true }).catch(() => {}));

const clip = (id, start, end, extra = {}) => ({ id, sourceIndex: 0, start, end, ...extra });
const near = (a, b, d, message) => assert.ok(Math.abs(a - b) <= d, `${message ?? ''} ${a} is not within ${d} of ${b}`);

test('an effect layer is checked field by field, and the error says what is allowed', () => {
  const e = E.normalizeEffect({ type: 'blur', at: 1, end: 3 });
  assert.equal(e.amount, E.EFFECTS.blur.amount); assert.match(e.id, /^[a-z0-9]+$/);
  assert.throws(() => E.normalizeEffect({ type: 'zap' }), /type must be grade, bw/);
  assert.throws(() => E.normalizeEffect({ type: 'blur', strenght: 1 }), /unknown field "strenght"/);
  assert.throws(() => E.normalizeEffect({ type: 'blur', at: 3, end: 1 }), /end must be after at/);
  assert.throws(() => E.normalizeEffect({ type: 'punch', mask: { shape: 'rect', x: 0, y: 0, w: 1, h: 0.5 } }), /takes no mask/);
  assert.throws(() => E.normalizeEffects([{ id: 'a', type: 'bw' }, { id: 'a', type: 'bw' }]), /used twice/);
  for (const type of Object.keys(E.EFFECTS)) assert.equal(E.normalizeEffect({ type }).type, type);
});

test('keys, easing and fades: strength at any second, and as lines for the renderer', () => {
  const e = { type: 'blur', at: 0, end: 4, keys: [[0, 0], [2, 1], [4, 0]] };
  near(E.amountAt(e, 1), 0.5, 1e-6); near(E.amountAt(e, 0.5), 0.156, 0.001); near(E.amountAt({ ...e, ease: 'linear' }, 0.5), 0.25, 1e-6);
  assert.equal(E.amountAt({ ...e, ease: 'hold' }, 1.9), 0); assert.equal(E.amountAt(e, 5), 0);
  const faded = { type: 'bw', at: 2, end: 6, amount: 1, fadeIn: 2, fadeOut: 1 };
  near(E.amountAt(faded, 3), 0.5, 1e-6); near(E.amountAt(faded, 5.5), 0.5, 1e-6);
  assert.deepEqual(E.amountPath({ type: 'bw', at: 0, end: 5, amount: 0.7 }), [[0, 0.7]]);
  for (const t of [0.3, 1.2, 2.7, 3.6]) { // the lines stay close to the curve
    const p = E.amountPath(e), i = p.findIndex(q => q[0] > t), [a, b] = [p[i - 1], p[i]];
    near(a[1] + (b[1] - a[1]) * (t - a[0]) / (b[0] - a[0]), E.amountAt(e, t), 0.02);
  }
});

test('a layer on a shot follows trims, speed, moves and cuts; a trim does not restart its fade', () => {
  const effects = [E.normalizeEffect({ id: 'e1', type: 'glow', clip: 'b', at: 12, end: 14 })];
  const at = clips => { const e = E.resolveEffects(effects, clips)[0]; return e && [e.at, e.end]; };
  assert.deepEqual(at([clip('a', 0, 3), clip('b', 10, 16)]), [5, 7]);
  assert.deepEqual(at([clip('b', 10, 16), clip('a', 0, 3)]), [2, 4]);
  assert.deepEqual(at([clip('a', 0, 3), clip('b', 10, 16, { speed: 2 })]), [4, 5]);
  assert.deepEqual(at([clip('b', 13, 16)]), [0, 1]); assert.equal(at([clip('a', 0, 3)]), undefined);
  const cut = applyOperations({ clips: [clip('b', 10, 16)], options: { effects } }, [{ op: 'split', at: 3 }], { sources: [{ duration: 30 }] });
  assert.equal(cut.clips.length, 2); assert.equal(E.resolveEffects(cut.options.effects, cut.clips).length, 2);
  const gone = applyOperations({ clips: [clip('a', 0, 3), clip('b', 10, 16)], options: { effects } }, [{ op: 'delete', clip: 'b' }], { sources: [{ duration: 30 }] });
  assert.deepEqual(gone.options.effects, []);
  const fade = E.resolveEffects([E.normalizeEffect({ type: 'fill', clip: 'b', at: 10, end: 16, amount: 1, fadeIn: 2 })], [clip('b', 11, 16)])[0];
  near(E.amountAt(fade, 0), 0.5, 1e-6); near(E.amountAt(fade, 1), 1, 1e-6);
});

test('operations add, change, reorder and remove layers', () => {
  let s = { clips: [clip('a', 0, 6)], options: {} }; const op = (...o) => { s = applyOperations(s, o, { sources: [{ duration: 30 }] }); return s.options.effects; };
  op({ op: 'add_effect', effect: { id: 'x', type: 'bw' } }, { op: 'add_effect', effect: { id: 'y', type: 'grain', amount: 0.2 } });
  assert.deepEqual(op({ op: 'update_effect', id: 'y', effect: { keys: [[0, 0], [2, 1]] }, index: 0 }).map(e => e.id), ['y', 'x']);
  assert.equal(s.options.effects[0].amount, undefined);
  assert.equal(op({ op: 'update_effect', id: 'y', effect: { amount: 0.5 } })[0].keys, undefined);
  assert.deepEqual(op({ op: 'remove_effect', id: 'y' }).map(e => e.id), ['x']);
  assert.throws(() => op({ op: 'update_effect', id: 'nope', effect: {} }), e => e.code === 'EFFECT_NOT_FOUND');
});

test('grade: neutral settings change nothing, sliders and colour families do what they say', () => {
  assert.equal(E.normalizeGrade({ exposure: 0, contrast: 0 }), null);
  assert.throws(() => E.normalizeGrade({ exposure: 9 }), /exposure/); assert.throws(() => E.normalizeGrade({ glow: 1 }), /glow/);
  const g = s => E.gradeFunction(E.normalizeGrade(s));
  const grey = [0.5, 0.5, 0.5], lum = c => (c[0] + c[1] + c[2]) / 3;
  assert.ok(lum(g({ exposure: 0.5 })(...grey)) > 0.55); assert.ok(lum(g({ shadows: 0.6 })(0.15, 0.15, 0.15)) > 0.16);
  const warm = g({ temperature: 0.5 })(...grey); assert.ok(warm[0] > warm[2]);
  const blue = [0.2, 0.3, 0.8], red = [0.8, 0.2, 0.2], only = g({ colors: { blue: { saturation: -1 } } });
  const spread = c => Math.max(...c) - Math.min(...c);
  assert.ok(spread(only(...blue)) < spread(blue) * 0.4); near(spread(only(...red)), spread(red), 0.02);
  const f = E.curveFunction([[0, 0], [0.5, 0.7], [1, 1]]); near(f(0.5), 0.7, 0.01); near(f(1), 1, 1e-6);
  let last = -1; for (let x = 0; x <= 1; x += 0.02) { assert.ok(f(x) >= last - 1e-9, 'a curve never folds back'); last = f(x); }
  assert.match(E.cubeFile(g({ exposure: 0.2 }), 'T', 3), /LUT_3D_SIZE 3\n/);
});

test('every look builds valid layers; hits need moments', () => {
  for (const [name, p] of Object.entries(E.EFFECT_PRESETS)) {
    const layers = E.presetEffects(name, { at: 0, end: 8, ...(p.on ? { times: [1, 2, 3] } : {}) });
    assert.ok(layers.length >= 1, name); assert.deepEqual(E.normalizeEffects(layers), layers, name);
  }
  assert.throws(() => E.presetEffects('beat-punch', {}), /needs moments/);
  assert.throws(() => E.presetEffects('nope'), e => e.code === 'UNKNOWN_PRESET');
  const many = E.presetEffects('beat-flash', { times: Array.from({ length: 130 }, (_, i) => i / 2) });
  assert.equal(many.length, 3); assert.ok(many.every(e => e.keys.length <= E.MAX_EFFECT_KEYS));
});

test('a layer only costs time where it does something', () => {
  assert.deepEqual(activeSpans([[0, 0.5]], 0, 10), [[0, 10]]);
  assert.deepEqual(activeSpans([[0, 0], [2, 0], [2.1, 1], [2.4, 0], [6, 0], [6.1, 1], [6.4, 0]], 0, 10), [[2, 2.4], [6, 6.4]]);
  assert.deepEqual(activeSpans([[0, 0], [1, 0]], 0, 10), []);
  assert.ok(activeSpans(Array.from({ length: 90 }, (_, i) => [[i, 0], [i + 0.1, 1], [i + 0.2, 0]]).flat(), 0, 90).length <= 12);
});

test('free layers move from key to key; a move that began before the layer goes on', () => {
  const o = normalizeOverlay({ sourceIndex: 0, start: 0, end: 4, at: 0, mode: 'pip', keys: [[0, 0.3, 0.3, 0.3], [4, 0.7, 0.7, 0.5, 0]] });
  assert.deepEqual(layerAt(o, 2), { x: 0.5, y: 0.5, size: 0.4, opacity: 0.5 });
  const later = normalizeOverlay({ ...o, keys: o.keys.map(([t, ...k]) => [t - 1, ...k]) });
  near(layerAt(later, 1).x, 0.5, 1e-9);
  assert.throws(() => normalizeOverlay({ sourceIndex: 0, start: 0, end: 4, mode: 'full', x: 0.5 }), /for mode pip/);
  assert.throws(() => normalizeOverlay({ sourceIndex: 0, start: 0, end: 4, blend: 'zap' }), /blend/);
  near(volumeAt({ gain: 0.5, volume: [[2, 1], [4, 0]] }, 3), 0.25, 1e-9);
});

test('merge: effects of both sides are kept, and a layer of a removed shot goes with it', () => {
  const clips = [clip('a', 0, 4), clip('b', 10, 14)], base = { clips, options: { effects: [{ id: 'e1', type: 'bw', clip: 'b', amount: 1 }] } };
  const mine = { clips, options: { effects: [...base.options.effects, { id: 'e2', type: 'grain', at: 5, end: 7, amount: 0.4 }] } };
  const theirs = { clips: [clip('a', 0, 2), clip('b', 10, 14)], options: { effects: [...base.options.effects, { id: 'e3', type: 'glow', clip: 'a', amount: 0.5 }] } };
  const m = mergeEdits({ base, mine, theirs });
  assert.deepEqual(m.conflicts, []); assert.deepEqual(m.options.effects.map(e => e.id).sort(), ['e1', 'e2', 'e3']);
  assert.deepEqual([m.options.effects.find(e => e.id === 'e2').at, m.options.effects.find(e => e.id === 'e2').end], [3, 5]);
  const without = mergeEdits({ base, mine, theirs: { clips: [clip('a', 0, 4)], options: { effects: [] } } });
  assert.ok(!without.options.effects.some(e => e.clip === 'b'));
});

test('stories: effects in beats, on scenes and on events', () => {
  const story = { ...structuredClone(STORY_GUIDE.example), effects: [{ preset: 'dream', scene: 'count' }, { preset: 'beat-punch', on: 'beats', every: 4 }, { preset: 'impact-shake', on: [{ event: 'big.in' }] }, { type: 'blur', at: { beat: 8 }, beats: 2, keys: [[0, 0.6], [2, 0]] }] };
  const c = compileStory(story), blur = c.effects.at(-1);
  assert.deepEqual(c.warnings, []); assert.deepEqual([c.effects[0].at, c.effects[0].end], [2.5, 5]);
  assert.deepEqual([blur.at, blur.end, blur.keys], [5, 6.25, [[5, 0.6], [6.25, 0]]]);
  assert.ok(c.effects.find(e => e.type === 'shake').keys.some(k => Math.abs(k[0] - c.events['big.in']) < 0.02));
  assert.deepEqual(c.effects.map(e => e.id), c.effects.map((_, i) => `fx${i + 1}`)); // the same story gives the same layers
  const bad = effect => () => compileStory({ ...story, effects: [effect] });
  assert.throws(bad({ type: 'blur', scene: 'nope' }), /no scene "nope"/); assert.throws(bad({ preset: 'beat-punch' }), /needs moments/); assert.throws(bad({ type: 'blur', at: { beat: 99 } }), /inside the story/);
});

test('the editor speaks Dutch for every effect, look and slider', async () => {
  const names = [...Object.values(E.EFFECTS).map(e => e.name), ...Object.values(E.EFFECT_PRESETS).map(p => p.about), ...Object.values(E.GRADE_SLIDERS).map(s => s.name)];
  const source = await fs.readFile(new URL('../public/effects-panel.js', import.meta.url), 'utf8');
  for (const m of source.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)) names.push(m[1].replace(/\\'/g, "'"));
  for (const m of source.matchAll(/const [A-Z]+_NAMES = \{([^}]*)\}/g)) for (const v of m[1].matchAll(/: '([^']+)'/g)) names.push(v[1]);
  assert.deepEqual([...new Set(names)].filter(n => !(n in NL)), []);
});

// ------------------------------------------------------------------------------------------------ real pictures
const media = path.join(root, 'media');
const make = async (name, graph, seconds = 8) => { await fs.mkdir(media, { recursive: true }); const file = path.join(media, name); if (!fsSync.existsSync(file)) run(['-f', 'lavfi', '-i', `${graph}${graph.includes('=') ? ':' : '='}s=640x360:r=30:d=${seconds}`, '-f', 'lavfi', '-i', `sine=f=440:d=${seconds}`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file]); return file; };
const pixel = (file, x, y) => { const b = run(['-i', file, '-frames:v', '1', '-vf', 'scale=64:36:flags=area,format=rgb24', '-f', 'rawvideo', '-']), i = (Math.floor(y * 36) * 64 + Math.floor(x * 64)) * 3; return [b[i], b[i + 1], b[i + 2]]; };
const projectOf = async (files, operations = []) => {
  const p = await studio.createProject({ name: 'effects', inputs: files }), id = (p.project ?? p).id;
  const now = async () => (await studio.getProject(id)).revision;
  await studio.editProject(id, { revision: await now(), operations: [{ op: 'replace', clips: [clip('s1', 0, 3), clip('s2', 3.5, 6.5)] }, { op: 'set_options', options: { title: '', endTitle: '', label: '', fadeIn: 0, fadeOut: 0, allowJumpCuts: true } }, ...operations] });
  return { id, now };
};
const pictureOf = r => r.file ?? r.path ?? r.output;

test('studio_effects: a dry run shows the picture and saves nothing; a mask keeps the rest as it was', { skip }, async () => {
  const { id, now } = await projectOf([await make('red.mp4', 'color=c=0xc02020')]), revision = await now();
  const effect = { type: 'bw', clip: 's1', mask: { shape: 'rect', x: 0, y: 0, w: 0.5, h: 1, feather: 0 } };
  const dry = await studio.effectsProject(id, { action: 'add', effect, dryRun: true, image: true });
  assert.equal(await now(), revision); assert.deepEqual((await studio.getProject(id)).options.effects ?? [], []);
  const [l, r] = [pixel(pictureOf(dry.frame), 0.2, 0.5), pixel(pictureOf(dry.frame), 0.8, 0.5)];
  assert.ok(Math.max(...l) - Math.min(...l) < 14, `left is grey: ${l}`); assert.ok(r[0] - r[2] > 100, `right stays red: ${r}`);
  await assert.rejects(studio.effectsProject(id, { action: 'add', effect }), /revision is required/);
  const saved = await studio.effectsProject(id, { action: 'add', effect, revision });
  assert.deepEqual(saved.effects.map(e => e.onTimeline), [[0, 3]]);
  const cube = await studio.effectsProject(id, { action: 'cube', effect: { settings: { exposure: 0.3 } } }); assert.ok(fsSync.existsSync(cube.file));
  assert.ok((await callAgentTool('studio_guide', { topic: 'effects' })).presets['teal-orange']);
});

test('a frame of the edit is the frame of the render: fades and moves that are under way go on', { skip }, async () => {
  const { id } = await projectOf([await make('black.mp4', 'color=c=black'), await make('white.mp4', 'color=c=white')], [
    { op: 'add_effect', effect: { type: 'fill', at: 0, end: 6, amount: 1, fadeIn: 3, mask: { shape: 'rect', x: 0, y: 0, w: 0.25, h: 1, feather: 0 } } },
    { op: 'add_overlay', sourceIndex: 1, start: 0, end: 6, at: 0, mode: 'pip', keys: [[0, 0.5, 0.2, 0.3], [6, 0.9, 0.8, 0.3]] }]);
  const frame = async at => pictureOf(await studio.previewFrame(id, { at }));
  near(pixel(await frame(1.5), 0.1, 0.9)[0] / 255, 0.5, 0.08, 'half-way the fade'); near(pixel(await frame(4), 0.1, 0.9)[0] / 255, 1, 0.03, 'after the fade');
  const mid = await frame(3); assert.ok(pixel(mid, 0.7, 0.5)[1] > 200, 'the layer is half-way'); assert.ok(pixel(mid, 0.45, 0.2)[1] < 40);
  await assert.rejects(studio.previewFrame(id, { at: 99 }), e => e.code === 'INVALID_FRAME');
});

test('a long edit rendered in segments has the same picture, across the seams of an effect', { skip }, async () => {
  const file = await make('pattern.mp4', 'testsrc2', 15), sources = [{ file, name: 'pattern.mp4', duration: 15, width: 640, height: 360, fps: 30, hasAudio: true }];
  const clips = Array.from({ length: 9 }, (_, i) => clip(`k${i}`, i * 1.6, i * 1.6 + 1.6));
  const plan = validateClips(clips, sources, { allowJumpCuts: true });
  const effects = normalizeOptions({ effects: [{ type: 'grade', settings: { exposure: 0.5, temperature: 0.4 }, at: 0, end: 14, fadeIn: 7 }, { type: 'punch', at: 1, end: 9, keys: [[1, 0], [5, 0.5], [9, 0]] }] }).effects;
  const render = async (name, segmented) => { const jobRoot = path.join(root, 'jobs', name); await fs.mkdir(jobRoot, { recursive: true });
    const output = path.join(jobRoot, 'out.mp4'), r = await renderTrailer({ ...plan, clips: plan.clips.map(c => ({ ...c, file, hasAudio: false })) }, { jobRoot, output, resolution: '640x360', fps: 30, software: true, fadeIn: 0, fadeOut: 0, effects, segmented, cacheDir: path.join(root, 'cache', name), segmentOptions: { minSeconds: 1.5, maxSeconds: 3 } }); return { output, r }; };
  const [whole, parts] = await Promise.all([render('whole', false), render('parts', true)]);
  assert.ok((await fs.readdir(path.join(root, 'cache', 'parts'))).length >= 2, 'it was rendered in segments');
  const grab = file => run(['-i', file, '-vf', "select='not(mod(n,15))',scale=64:36:flags=area,format=gray", '-fps_mode', 'passthrough', '-f', 'rawvideo', '-']);
  const [a, b] = [grab(whole.output), grab(parts.output)]; assert.equal(a.length, b.length);
  for (let f = 0; f < a.length; f += 2304) { let d = 0; for (let i = 0; i < 2304; i++) d += Math.abs(a[f + i] - b[f + i]); assert.ok(d / 2304 < 3, `frame ${f / 2304 * 15}: ${(d / 2304).toFixed(2)} levels apart`); }
});

test('volume points: the sound of a shot goes down between them', { skip }, async () => {
  const { id, now } = await projectOf([await make('tone.mp4', 'color=c=gray')], [{ op: 'set', clip: 's1', volume: [[0.5, 1], [1.5, 0]] }]);
  await studio.exportProject(id, { revision: await now(), kind: 'preview' }); const { project } = await studio.waitProject(id, { timeoutSeconds: 120 });
  assert.equal(project.status, 'ready', project.message);
  const pcm = run(['-i', project.exports.at(-1).output, '-vn', '-ac', '1', '-ar', '8000', '-f', 's16le', '-']);
  const level = (from, to) => { let s = 0, n = 0; for (let i = Math.round(from * 8000); i < to * 8000; i++) { s += pcm.readInt16LE(i * 2) ** 2; n++; } return Math.sqrt(s / n); };
  const full = level(0.1, 0.4); near(level(0.95, 1.05) / full, 0.5, 0.12); assert.ok(level(2, 2.8) < full * 0.02); assert.ok(level(3.3, 4) > full * 0.4, 'the next shot is heard');
});
