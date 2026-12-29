import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-hdr-'));
Object.assign(process.env, { GAME_TRAILER_STUDIO_DATA_ROOT: path.join(root, 'data'), GAME_TRAILER_STUDIO_ALLOW_CUSTOM_DRIVE: '1', GAME_TRAILER_STUDIO_SOFTWARE: '1' });
const { onHlg, sdrToHlg, hlgToSdr, pqToHlg } = await import('../public/hdr.js');
const { hdrGraph, inTenBit, hlgColor, hlgAss, cubeFunction } = await import('../src/hdr.mjs');
const { cubeFile } = await import('../public/effects.js');
const studio = await import('../src/studio.mjs');
const { findFfmpegTools, probeMedia, inspectFfmpeg } = await import('../src/ffmpeg.mjs');
test.after(() => fs.rmSync(root, { recursive: true, force: true }));
const tools = findFfmpegTools(), ff = args => { const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args], { maxBuffer: 1 << 28 }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; };
const { capabilities } = await inspectFfmpeg({ smokeTest: false, tools });
const near = (a, b, by, what) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= by, `${what}: ${a.map(x => x.toFixed(3))} is not ${b.map(x => x.toFixed(3))}`));
const colours = [[1, 1, 1], [0.5, 0.5, 0.5], [1, 0.2, 0.1], [0.1, 0.4, 0.9], [0.02, 0.02, 0.02]];

test('SDR colours go to HLG and back unchanged; SDR white is reference white', () => {
  near(sdrToHlg(1, 1, 1), [0.75, 0.75, 0.75], 0.002, 'white');
  near(pqToHlg(0.5807, 0.5807, 0.5807), [0.75, 0.75, 0.75], 0.003, '203 nits in PQ');
  for (const c of colours) near(hlgToSdr(...sdrToHlg(...c)), c, 0.004, 'there and back');
});

test('a grade made for SDR gives the same colours in HDR and leaves highlights brighter than white', () => {
  const warm = (r, g, b) => [Math.min(1, r * 1.1), g, b * 0.8];
  for (const c of colours) near(hlgToSdr(...onHlg(warm)(...sdrToHlg(...c))), warm(...c), 0.01, 'graded');
  assert.ok(Math.min(...onHlg((...c) => c)(0.95, 0.95, 0.95)) > 0.94, 'highlights stay');
  assert.ok(Math.max(...onHlg(() => [1, 1, 1], { highlights: false })(0.95, 0.95, 0.95)) < 0.752, 'a flat colour stays at reference white');
  const fn = cubeFunction(cubeFile(warm, 'x', 17)); near(fn(0.33, 0.71, 0.52), warm(0.33, 0.71, 0.52), 0.01, 'read back from a .cube');
});

test('the HDR graph has no 8-bit picture filters left', () => {
  const graph = hdrGraph("[0:v:0]eq=contrast=1.2:saturation=1.1,vignette=angle=0.5,format=yuv420p[a];\n[a]drawbox=x=0:y=0:w=20:h=20:color=0xff0000:t=fill:enable='between(t,0,1)'[b];\n[b]zoompan=z='1+0.1*ot':x='(iw-iw/zoom)*0.5':y='(ih-ih/zoom)*0.5':d=1:s=640x360:fps=30[c];\n[c]drawtext=textfile='/x,white/y.txt':fontcolor=white[d];\n[d][m]alphamerge[e];\n[f][e]overlay=x=0:y=0[g];\n", { width: 640, height: 360, fps: 30 });
  assert.doesNotMatch(graph, /(^|[\],])(eq|vignette|zoompan|drawbox|alphamerge)=?/m);
  assert.doesNotMatch(graph, /format=(yuva?420p|gbrp)(?![0-9])/);
  assert.match(graph, /\/x,white\/y\.txt/, 'paths are left alone'); assert.match(graph, new RegExp(`fontcolor=${hlgColor('white')}`));
  assert.equal(hlgColor('black'), '0x000000'); assert.equal(hlgColor('white'), '0xBFBFBF');
  assert.equal(hlgAss('{\\c&H00FFFFFF}'), '{\\c&H00BFBFBF}');
});

test('an HDR export is 10-bit HLG with the colours of the SDR export', { skip: capabilities.libx265 && capabilities.drawtext ? false : 'needs libx265 and drawtext', timeout: 240_000 }, async () => {
  const file = path.join(root, 'colours.mp4');
  ff(['-f', 'lavfi', '-i', 'color=c=0x4080C0:s=640x360:r=30:d=4', '-f', 'lavfi', '-i', 'color=c=0xC04020:s=320x360:r=30:d=4', '-filter_complex', '[0][1]overlay=0:0,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709', '-c:v', 'libx264', '-crf', '4', file]);
  const made = await studio.createProject({ name: 'hdr', inputs: [file] }), id = (made.project ?? made).id, rev = async () => (await studio.getProject(id)).revision;
  await studio.editProject(id, { revision: await rev(), operations: [
    { op: 'replace', clips: [{ id: 'a', sourceIndex: 0, start: 0, end: 1.5, contrast: 1.2, saturation: 0.8, zoom: 1, zoomEnd: 1.2, framing: 'fill' }, { id: 'b', sourceIndex: 0, start: 2, end: 3.5, transition: 'fadewhite', transitionDuration: 0.4 }] },
    { op: 'set_options', options: { title: '', endTitle: '', label: 'x', fadeIn: 0, fadeOut: 0, allowJumpCuts: true, look: 'cinema' } },
    { op: 'add_effect', effect: { type: 'vignette', at: 0, end: 1 } }, { op: 'add_effect', effect: { type: 'bw', at: 1.7, end: 2.6, mask: { shape: 'rect', x: 0, y: 0, w: 1, h: 0.5, feather: 0 } } }] });
  await studio.exportProject(id, { revision: await rev(), formats: ['hd', 'hdr'] });
  const { project } = await studio.waitProject(id, { timeoutSeconds: 230 }); assert.equal(project.status, 'ready', `${project.message} ${project.errorDetail ?? ''}`);
  const [sdr, hdr] = project.exports.slice(-2); assert.equal(hdr.hdr, 'hlg'); assert.equal(hdr.encoder, 'libx265');
  const { video } = await probeMedia(hdr.output, tools); assert.equal(video.colorTransfer, 'arib-std-b67');
  const pix = spawnSync(tools.ffprobe, ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=pix_fmt,codec_tag_string,color_space,color_primaries', '-of', 'csv=p=0', hdr.output]); assert.match(String(pix.stdout), /hvc1,yuv420p10le,bt2020nc,bt2020/);
  assert.ok(Math.abs(hdr.duration - sdr.duration) < 0.05);
  // Two flat places of the picture, at moments with a grade, a zoom, a transition and a masked effect.
  const at = async (item, time) => { const f = await studio.previewFrame(id, { exportId: item.id, time }); const px = ff(['-i', f.file, '-vf', 'scale=16:9:flags=area,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', 'pipe:1']); return [[3, 2], [12, 2], [3, 6], [12, 6]].flatMap(([x, y]) => [...px.subarray((y * 16 + x) * 3, (y * 16 + x) * 3 + 3)].map(v => v / 255)); };
  for (const t of [0.5, 2.2]) near(await at(hdr, t), await at(sdr, t), 0.06, `at ${t} s`);
  const check = await studio.qcExport(id, { exportId: hdr.id }); assert.equal(check.height, 1080);
});

const tags = 'setparams=range=tv:color_primaries=bt2020:color_trc=arib-std-b67:colorspace=bt2020nc';
const luma = args => { const b = ff([...args, '-f', 'rawvideo', '-pix_fmt', 'yuv420p10le', 'pipe:1']); return new Uint16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
test('an 8-bit filter runs on the 10-bit picture without losing a step', () => {
  const ramp = `color=black:s=1016x16:r=30:d=0.1,format=yuv420p10le,geq=lum='X':cb='X*2':cr='1016-X*2',${tags}`, frame = ['-map', '[o]', '-frames:v', '1'];
  const plain = luma(['-filter_complex', `${ramp}[o]`, ...frame]);
  assert.deepEqual(luma(['-filter_complex', [`${ramp}[i]`, ...inTenBit('i', 'o', 'null')].join(';'), ...frame]), plain);
  assert.equal(hdrGraph(`${inTenBit('i', 'stab0', 'null').join(';\n')};\n`, { width: 640, height: 360, fps: 30 }).match(/format=yuv420p,null/g).length, 4, 'the graph of an HDR export leaves these lines alone');
});

test('stabilised HDR shots and nested edits with HDR footage keep 10 bit and their highlights', { skip: capabilities.libx265 && capabilities.vidstab ? false : 'needs libx265 and vid.stab', timeout: 240_000 }, async () => {
  // A soft dark ramp with a bright spot that shakes a little: 8 bit has about 13 steps for it, 10 bit about 50.
  const sky = path.join(root, 'sky.mp4'), plain = { title: '', endTitle: '', label: '', fadeIn: 0, fadeOut: 0 }, shake = '6*sin(N/3)';
  ff(['-f', 'lavfi', '-i', 'color=black:s=1280x720:r=30:d=1.6,format=yuv420p10le', '-vf', `geq=lum='if(lt(hypot(X-200-${shake},Y-200),50),900,300+60*(X+${shake})/W+if(lt(mod(X+${shake},160),6)*lt(Y,150),200,0))':cb=512:cr=512,${tags}`, '-c:v', 'libx265', '-crf', '6', '-x265-params', 'log-level=error', '-pix_fmt', 'yuv420p10le', sky]);
  const make = async (name, input, clips) => { const m = await studio.createProject({ name, inputs: input }), id = (m.project ?? m).id; await studio.editProject(id, { revision: 1, operations: [{ op: 'replace', clips }, { op: 'set_options', options: plain }] }); return id; };
  const rev = async id => (await studio.getProject(id)).revision, idle = id => studio.waitProject(id, { until: 'idle', timeoutSeconds: 120 });
  const inner = await make('inner', [sky], [{ id: 'a', sourceIndex: 0, start: 0, end: 1.4, stabilize: 0.5 }]), outer = await make('outer', [sky], [{ id: 'z', sourceIndex: 0, start: 0, end: 0.6 }]);
  await studio.nestProject(outer, { action: 'insert', from: inner, at: 0.6, revision: await rev(outer) }); await idle(outer);
  for (const [id, time, what] of [[inner, 0.7, 'stabilised'], [outer, 1.4, 'nested']]) {
    await studio.exportProject(id, { revision: await rev(id), formats: ['hdr'] });
    const { project } = await studio.waitProject(id, { timeoutSeconds: 200 }); assert.equal(project.status, 'ready', `${project.message} ${project.errorDetail ?? ''}`);
    assert.ok(!project.warnings.some(w => /8 bit|SDR/.test(w)), project.warnings.join(' '));
    const at = crop => luma(['-ss', String(time), '-i', project.exports.at(-1).output, '-frames:v', '1', '-vf', `crop=${crop}`]);
    assert.ok(new Set(at('1400:2:300:700').subarray(0, 2800)).size > 35, `${what}: every step of the ramp is there`);
    // Anywhere in the picture: vid.stab crops and moves it differently in each FFmpeg version. White is 721; the rest of this scene stays under 600.
    const bright = at('1920:1080:0:0').subarray(0, 1920 * 1080).filter(v => v > 860).length;
    assert.ok(bright > 5000, `${what}: the highlight is brighter than white (${bright} pixels)`);
  }
});

test('an HDR10 export has PQ, the facts a TV asks for and the colours of the SDR export, with an old intro in front', { skip: capabilities.libx265 ? false : 'needs libx265', timeout: 240_000 }, async () => {
  const shot = path.join(root, 'shot.mp4'), intro = path.join(root, 'intro.mp4');
  const flat = (file, colour, matrix, label, seconds) => ff(['-f', 'lavfi', '-i', `color=c=${colour}:s=640x360:r=30:d=${seconds}`, '-vf', `format=gbrp,scale=out_color_matrix=${matrix}:out_range=tv,format=yuv420p,setparams=range=tv:colorspace=${label}`, '-c:v', 'libx264', '-crf', '4', '-colorspace', label, file]);
  flat(shot, '0x4080C0', 'bt709', 'bt709', 2); flat(intro, '0xC04020', 'bt601', 'smpte170m', 0.5);
  await studio.saveBrand({ name: 'Old intro', intro });
  const made = await studio.createProject({ name: 'hdr10', inputs: [shot] }), id = (made.project ?? made).id;
  await studio.editProject(id, { revision: 1, operations: [{ op: 'replace', clips: [{ id: 'a', sourceIndex: 0, start: 0, end: 0.6 }] }, { op: 'set_options', options: { title: '', endTitle: '', label: '', fadeIn: 0, fadeOut: 0, brand: 'old-intro' } }] });
  await studio.exportProject(id, { revision: (await studio.getProject(id)).revision, formats: ['hd', 'hdr10'] });
  const { project } = await studio.waitProject(id, { timeoutSeconds: 230 }); assert.equal(project.status, 'ready', `${project.message} ${project.errorDetail ?? ''}`);
  const [sdr, hdr] = project.exports.slice(-2); assert.equal(hdr.hdr, 'pq'); assert.equal(hdr.width, 3840);
  const { video } = await probeMedia(hdr.output, tools); assert.deepEqual([video.colorTransfer, video.colorPrimaries, video.colorSpace], ['smpte2084', 'bt2020', 'bt2020nc']);
  const side = spawnSync(tools.ffprobe, ['-v', 'error', '-select_streams', 'v', '-read_intervals', '%+#1', '-show_frames', '-of', 'json', hdr.output]); assert.match(String(side.stdout), /Mastering display metadata/);
  const at = async (item, time) => [...ff(['-i', (await studio.previewFrame(id, { exportId: item.id, time, size: 'large' })).file, '-vf', 'scale=1:1:flags=area,format=rgb24', '-frames:v', '1', '-f', 'rawvideo', 'pipe:1'])].map(v => v / 255);
  for (const [time, colour, what] of [[0.25, [192, 64, 32], 'the intro'], [0.8, [64, 128, 192], 'the shot']]) for (const item of [sdr, hdr]) near(await at(item, time), colour.map(v => v / 255), 0.05, `${what}, ${item.format}`);
});
