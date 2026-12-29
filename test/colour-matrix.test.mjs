import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-matrix-'));
Object.assign(process.env, { GAME_TRAILER_STUDIO_DATA_ROOT: path.join(root, 'data'), GAME_TRAILER_STUDIO_ALLOW_CUSTOM_DRIVE: '1', GAME_TRAILER_STUDIO_SOFTWARE: '1' });
const { safeChain, safeGraph, to709 } = await import('../src/matrix.mjs');
const studio = await import('../src/studio.mjs');
const { findFfmpegTools, inspectFfmpeg, probeMedia } = await import('../src/ffmpeg.mjs');
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const tools = findFfmpegTools(), ff = args => { const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; };
const { capabilities } = await inspectFfmpeg({ smokeTest: false, tools });
// A wrong matrix moves red and green; a JPEG is coarse in blue.
const near = (got, goal, by, what, blue = by) => got.forEach((v, i) => assert.ok(Math.abs(v - goal[i]) <= (i === 2 ? blue : by), `${what}: ${got} is not ${goal}`));

test('sources come to BT.709 once, and only when they are something else', () => {
  assert.equal(to709('bt709'), ''); assert.equal(to709(undefined), '', 'nobody looked: left alone');
  assert.equal(to709(''), 'setparams=colorspace=bt709,', 'video without a label is only labelled');
  assert.match(to709('smpte170m'), /^scale=out_color_matrix=bt709/); assert.match(to709(undefined, { still: true }), /in_color_matrix=bt601/);
  assert.match(to709('gbr', { still: true, alpha: true }), /format=yuva420p/);
});

test('filters that work in RGB get a stated way there and back', () => {
  assert.equal(safeChain('eq=contrast=1.1,hflip').chain, 'eq=contrast=1.1,hflip', 'nothing to say about the rest');
  const one = safeChain("eq=contrast=1.1,lut3d=file='/a,b.cube',curves=all='0/0 1/1',vignette").chain;
  assert.match(one, /^eq=contrast=1\.1,scale=in_color_matrix=bt709,lut3d=file='\/a,b\.cube',curves=all='0\/0 1\/1',scale=out_color_matrix=bt709[^']*,vignette$/, 'one way there and back for filters next to each other');
  const graph = safeGraph("[0:v:0]format=gbrp[a];\n[a]format=yuv420p[b];\n[1:v]format=rgba[l];\n[b][l]overlay=x=0:y=0[v];\n[0:a:0]aresample=48000[s];\n");
  assert.match(graph, /\[0:v:0\]scale=in_color_matrix=bt709,format=gbrp\[a\]/); assert.match(graph, /\[a\]scale=out_color_matrix=bt709/);
  assert.match(graph, /\[l\]scale=out_color_matrix=bt709.*\[lm\]/); assert.match(graph, /\[b\]\[lm\]overlay/); assert.match(graph, /\[0:a:0\]aresample=48000\[s\]/);
});

test('one colour stays one colour: whatever the file says or does not say, with and without a look', { skip: capabilities.lut3d === false ? 'needs lut3d' : false, timeout: 240_000 }, async () => {
  const goal = [192, 64, 32], C = 'color=c=0xC04020:s=640x360:r=30:d=2', files = {};
  const video = (name, matrix, label, range = 'tv') => { files[name] = path.join(root, `${name}.mp4`); ff(['-f', 'lavfi', '-i', C, '-vf', `format=gbrp,scale=out_color_matrix=${matrix}:out_range=${range},format=yuv420p,setparams=range=${range}:colorspace=${label}`, '-c:v', 'libx264', '-crf', '4', '-colorspace', label === 'unknown' ? 'unspecified' : label, '-color_range', range, files[name]]); };
  video('hd', 'bt709', 'bt709'); video('nolabel', 'bt709', 'unknown'); video('old', 'bt601', 'smpte170m'); video('full', 'bt709', 'bt709', 'pc');
  files.png = path.join(root, 'still.png'); ff(['-f', 'lavfi', '-i', C, '-frames:v', '1', '-pix_fmt', 'rgb24', files.png]);
  files.jpg = path.join(root, 'still.jpg'); ff(['-f', 'lavfi', '-i', C, '-frames:v', '1', '-vf', 'scale=out_color_matrix=bt601:out_range=pc,format=yuvj420p', '-q:v', '1', files.jpg]);
  const names = Object.keys(files), made = await studio.createProject({ name: 'matrix', inputs: Object.values(files) }), id = (made.project ?? made).id, rev = async () => (await studio.getProject(id)).revision;
  const pixel = (file, time, matrix) => [...ff([...(time === null ? [] : ['-ss', String(time)]), '-i', file, '-vf', `scale=in_color_matrix=${matrix}:out_range=pc:flags=accurate_rnd,format=rgb24,scale=1:1:flags=area`, '-frames:v', '1', '-f', 'rawvideo', 'pipe:1'])];
  for (const [look, temperature] of [['neutral', 0], ['cinema', 0], ['neutral', 0.4]]) {
    await studio.editProject(id, { revision: await rev(), operations: [{ op: 'replace', clips: names.map((n, i) => ({ id: n, sourceIndex: i, start: 0, end: 1, temperature })) },
      { op: 'set_options', options: { title: '', endTitle: '', label: '', fadeIn: 0, fadeOut: 0, allowJumpCuts: true, look } }] });
    await studio.exportProject(id, { revision: await rev(), formats: ['hd'] });
    const { project } = await studio.waitProject(id, { timeoutSeconds: 200 }); assert.equal(project.status, 'ready', `${project.message} ${project.errorDetail ?? ''}`);
    const item = project.exports.at(-1); assert.equal((await probeMedia(item.output, tools)).video.colorSpace, 'bt709');
    const got = names.map((_, i) => pixel(item.output, i + 0.5, 'bt709'));
    if (look === 'neutral' && !temperature) got.forEach((c, i) => near(c, goal, 7, names[i]));
    got.forEach((c, i) => near(c, got[0], 5, `${look} ${temperature}, ${names[i]} next to HD video`));
    // The picture an agent or a person looks at is a JPEG: it shows the colour of the video.
    const seen = await studio.previewFrame(id, { exportId: item.id, time: 0.5, size: 'large' }); near(pixel(seen.file, null, 'bt601'), got[0], 5, 'a frame of the render', 14);
  }
  for (const [i, n] of names.entries()) near(pixel((await studio.previewFrame(id, { sourceIndex: i, time: 0.5, size: 'large' })).file, null, 'bt601'), goal, 6, `a frame of ${n}`, 14);
});
