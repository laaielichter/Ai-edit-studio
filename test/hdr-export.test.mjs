import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-hdr-'));
Object.assign(process.env, { GAME_TRAILER_STUDIO_DATA_ROOT: path.join(root, 'data'), GAME_TRAILER_STUDIO_ALLOW_CUSTOM_DRIVE: '1', GAME_TRAILER_STUDIO_SOFTWARE: '1' });
const { onHlg, sdrToHlg, hlgToSdr, pqToHlg } = await import('../public/hdr.js');
const { hdrGraph, hlgColor, hlgAss, cubeFunction } = await import('../src/hdr.mjs');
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
