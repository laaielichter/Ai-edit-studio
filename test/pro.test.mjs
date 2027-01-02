// 0.13: retakes, censor, redact, split screen, chroma key, waveform, scene split, the ship gate, estimates,
// story variables, derived files, localisation, and the engine fixes that came with them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aes-pro-'));
process.env.GAME_TRAILER_STUDIO_DATA_ROOT = root;
process.env.GAME_TRAILER_STUDIO_ALLOW_CUSTOM_DRIVE = '1';
process.env.GAME_TRAILER_STUDIO_SOFTWARE = '1';
const pro = await import('../src/pro.mjs');
const { buildFilter, filterPath } = await import('../src/render.mjs');
const { validateClips, normalizeOptions, EXPORT_PRESETS } = await import('../src/editing.mjs');
const { applyOperations, normalizeOverlay } = await import('../public/edit-ops.js');
const { agentTools, callAgentTool, compactProject, toolsForProfile, fullInputSchema, validateArguments, TOOL_PROFILES } = await import('../src/agent-tools.mjs');
const { apiTimeoutMs } = await import('../cli.mjs');
const { findFfmpegTools } = await import('../src/ffmpeg.mjs');
const tools = (() => { try { return findFfmpegTools(); } catch { return {}; } })();

const say = (text, gap = 0.3) => { let t = 0.2; return text.split(' ').map(w => { const o = { start: Math.round(t * 100) / 100, end: Math.round((t + 0.2) * 100) / 100, text: w }; t += gap + (/[.!?]$/.test(w) ? 0.3 : 0); return o; }); };
const src = (duration, extra = {}) => ({ duration, hasAudio: true, file: `/media/s${duration}.mp4`, name: `s${duration}.mp4`, ...extra });

test('retakes: a repeated take, a false start and a stutter are found; emphasis and plain repetition are not', () => {
  const words = say('So today we are going to talk about. So today we are going to talk about video editing. It is hard work. I think I think the best tool is local. It is very very good. No no no. Thanks for watching.');
  const found = pro.findRetakes(words);
  assert.deepEqual(found.map(r => r.reason), ['repeated take', 'stutter']);
  assert.equal(found[0].remove.text, 'So today we are going to talk about.');
  assert.match(found[0].keep.text, /video editing\.$/);
  assert.equal(found[0].remove.from, 0); assert.equal(found[0].remove.to, 7);
  assert.equal(found[1].remove.text, 'I think'); assert.equal(found[1].keep.from, found[1].remove.to + 1);
  // keep:"first" removes the later take instead
  const first = pro.findRetakes(words, { keep: 'first' })[0];
  assert.match(first.remove.text, /video editing\.$/); assert.equal(first.keep.from, 0);
  // three takes in a row: everything before the last one goes
  const three = pro.findRetakes(say('Welcome back to the channel. Welcome back to the. Welcome back to the channel everyone. Today we cook.'));
  assert.equal(three.filter(r => r.reason === 'repeated take').length >= 1, true);
  assert.equal(three[0].remove.from, 0);
  assert.match(three.at(-1).keep.text, /everyone\.$/);
  // different sentences are left alone
  assert.deepEqual(pro.findRetakes(say('First we open the file. Then we cut the clip. Finally we render it.')), []);
});

test('censor: list words and phrases become padded source ranges; captions are starred; ranges follow the edit', () => {
  const words = say('This is damn hard and DAMN, it works.');
  const set = pro.censorSet(['Damn']);
  const hits = pro.findCensorRanges(words, set, { sourceIndex: 0 });
  assert.equal(hits.length, 2);
  assert.ok(hits[0].start < words[2].start && hits[0].end > words[2].end, 'padded around the word');
  assert.ok(hits[0].start >= words[1].end, 'but never into the previous word');
  assert.equal(pro.maskWord('damn,'), 'd***,'); assert.equal(pro.maskWord('Über'), 'Ü***');
  assert.equal(pro.maskText('This is damn hard and DAMN, it works.', set), 'This is d*** hard and D***, it works.');
  assert.equal(pro.maskText('Nothing here', set), 'Nothing here');
  // source → timeline: a cut before the word moves it earlier, a 2x shot halves it, an unused word is not in the edit
  const clips = [{ sourceIndex: 0, start: 1, end: 4 }, { sourceIndex: 0, start: 6, end: 10, speed: 2 }];
  const t = pro.timelineRanges([{ sourceIndex: 0, start: 2, end: 2.5 }, { sourceIndex: 0, start: 8, end: 9 }, { sourceIndex: 0, start: 4.5, end: 5 }, { sourceIndex: 1, start: 2, end: 3 }], clips);
  assert.deepEqual(t.map(r => [r.start, r.end]), [[1, 1.5], [4, 4.5]]);
  assert.throws(() => pro.normalizeBleeps([{ sourceIndex: 0, start: 3, end: 2 }]), /start < end/);
  assert.deepEqual(pro.normalizeMaskWords(['Damn', 'damn!', ' ']), ['damn']);
  assert.ok(pro.CENSOR_LISTS.en.length > 10 && pro.CENSOR_LISTS.nl.length > 10);
});

test('render graph: bleeps mute the shot sound and add a tone; timed gains are decided per small frame', () => {
  const plan = validateClips([{ sourceIndex: 0, start: 0, end: 6 }, { sourceIndex: 0, start: 8, end: 12, gain: 0 }], [src(30)]);
  const g = buildFilter(plan, { width: 1280, height: 720, fps: 30, gameGain: 1, bleeps: [{ start: 2, end: 3, mode: 'bleep' }, { start: 7, end: 7.6, mode: 'mute' }] });
  // loudnorm flushes its last seconds as one frame: without asetnsamples the gain of the last shot was ignored
  assert.match(g, /loudnorm=I=-18:TP=-2:LRA=10,aresample=48000,asetpts=N\/SR\/TB,asetnsamples=n=1024:p=0,/);
  assert.match(g, /volume=0:enable='gte\(t,6\.000\)\*lt\(t,10\.000\)'/, 'the muted last shot');
  assert.match(g, /volume=0:enable='between\(t,2\.000,3\.000\)',volume=0:enable='between\(t,7\.000,7\.600\)'/);
  assert.match(g, /sine=frequency=1000.*between\(t,2\.000,3\.000\)\)':eval=frame/);
  assert.doesNotMatch(g.match(/sine=frequency=1000[^\n]*/)[0], /7\.000/, 'a muted range gets no tone');
  assert.match(g, /\[gamepre\]\[bleeptone\]amix=inputs=2/);
  const plain = buildFilter(plan, { width: 1280, height: 720, fps: 30 });
  assert.doesNotMatch(plain, /bleeptone|gamepre/);
});

test('render graph: regions blur, pixelate and box under the text; segments use their own time', () => {
  const regions = pro.normalizeRegions([{ x: 0.1, y: 0.1, w: 0.3, h: 0.2, start: 1, end: 4 }, { x: 0.5, y: 0.5, w: 0.2, h: 0.2, mode: 'pixelate' }, { x: 0, y: 0.9, w: 1, h: 0.1, start: 2, mode: 'box', color: '#FF00FF' }]);
  assert.equal(regions[1].end, null); assert.equal(regions[2].color, '#ff00ff');
  const plan = validateClips([{ sourceIndex: 0, start: 0, end: 8 }], [src(30)]);
  const g = buildFilter(plan, { width: 1280, height: 720, fps: 30, regions, drawtext: true, title: 'T', titleFile: '/t.txt' });
  assert.match(g, /\[rgin\]split=2\[rg0a\]\[rg0b\];\n\[rg0b\]crop=384:144:128:72,boxblur=/);
  assert.match(g, /overlay=x=128:y=72:enable='between\(t,1\.000,4\.000\)'\[rg0\]/);
  assert.match(g, /flags=area,scale=256:144:flags=neighbor/);
  assert.match(g, /drawbox=x=0:y=648:w=1280:h=72:color=0xff00ff:t=fill:enable='between\(t,2\.000,8\.000\)'/);
  assert.ok(g.indexOf('drawbox') < g.indexOf("drawtext=textfile="), 'regions sit under the title');
  const seg = buildFilter(plan, { width: 1280, height: 720, fps: 30, regions, stage: 'segment', timeOffset: 3 });
  assert.match(seg, /between\(t,0\.000,1\.000\)'\[rg0\]/, 'a region that started before the segment is cut to it');
  for (const bad of [[{ x: 0.9, y: 0, w: 0.3, h: 0.1 }], [{ x: 0, y: 0, w: 0.1, h: 0.1, mode: 'smear' }], [{ x: 0, y: 0, w: 0.1, h: 0.1, start: 5, end: 2 }], Array(21).fill({ x: 0, y: 0, w: 0.1, h: 0.1 })]) assert.throws(() => pro.normalizeRegions(bad));
  assert.throws(() => normalizeOptions({ regions: [{ x: 2, y: 0, w: 0.1, h: 0.1 }] }), e => e.code === 'INVALID_REGION');
});

test('overlays: split screen takes half the frame, a key removes the green screen, a waveform draws the sound', () => {
  assert.equal(normalizeOverlay({ sourceIndex: 1, start: 0, end: 3, mode: 'split' }).position, 'right');
  assert.throws(() => normalizeOverlay({ sourceIndex: 1, start: 0, end: 3, mode: 'split', position: 'top-left' }), /split needs position/);
  assert.throws(() => normalizeOverlay({ sourceIndex: 1, start: 0, end: 3, mode: 'pip', position: 'left' }), /only for mode split/);
  const keyed = normalizeOverlay({ sourceIndex: 1, start: 0, end: 3, mode: 'pip', key: 'Green' });
  assert.deepEqual([keyed.key, keyed.keySimilarity, keyed.keyBlend], ['#00ff00', 0.3, 0.08]);
  assert.equal(normalizeOverlay({ sourceIndex: 1, start: 0, end: 3 }).key, undefined, 'no key field unless asked');
  assert.throws(() => normalizeOverlay({ sourceIndex: 1, start: 0, end: 3, key: 'pink' }), /key must be/);
  const state = applyOperations({ clips: [{ id: 'a', sourceIndex: 0, start: 0, end: 10 }], options: {} }, [
    { op: 'add_overlay', sourceIndex: 1, start: 0, end: 3, at: 1, mode: 'split', position: 'left' },
    { op: 'add_overlay', sourceIndex: 1, start: 3, end: 6, at: 5, mode: 'pip', position: 'bottom-right', key: '#0000FF', keySimilarity: 0.2 }], { sources: [10, 10] });
  const plan = validateClips(state.clips, [src(10), src(10)]);
  const g = buildFilter(plan, { width: 1920, height: 1080, fps: 30, overlays: state.options.overlays, overlayInputs: [1, 2], overlayAudioInputs: [null, null], waveform: 'bottom', colors: { accent: '#FFB400' } });
  assert.match(g, /scale=960:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=960:1080/, 'the layer fills the left half');
  assert.match(g, /\[sp0b\]crop=960:1080:\(iw-ow\)\/2:0\[sp0c\];\n\[sp0a\]\[sp0c\]overlay=x=960:y=0:eof_action=pass:enable='between\(t,1\.000,4\.000\)'/, 'the centre of the edit moves right');
  assert.match(g, /chromakey=color=0x0000ff:similarity=0\.200:blend=0\.080,despill=type=blue,format=yuva420p/);
  assert.doesNotMatch(g.split('\n').find(l => l.includes('chromakey')), /pad=iw\+/, 'a keyed layer has no white frame');
  assert.match(g, /\[acat\]asplit=2\[acatm\]\[wavsrc\]/); assert.match(g, /showwaves=s=1612x172:mode=cline:rate=30:colors=0xFFB400/);
  assert.match(g, /\[acatm\]loudnorm=I=-18/, 'the mix reads the other half of the split');
  assert.doesNotMatch(buildFilter(plan, { width: 1920, height: 1080, fps: 30 }), /showwaves|asplit=2\[acatm\]/);
  assert.equal(normalizeOptions({}).waveform, 'off');
});

test('monitor green screen: the key colour and its shades become transparent, other colours stay', async () => {
  const { keyPixels } = await import('../public/chroma.js');
  const px = new Uint8ClampedArray([0, 255, 0, 255, 20, 200, 30, 255, 200, 40, 40, 255, 255, 255, 255, 255, 0, 0, 255, 255]);
  assert.equal(keyPixels(px, '#00ff00', 0.3, 0.08), 2);
  const alpha = [...px].filter((_, i) => i % 4 === 3);
  assert.deepEqual([alpha[0], alpha[1], alpha[2], alpha[4]], [0, 0, 255, 255], 'pure and darker green cleared; red and blue kept');
  assert.ok(alpha[3] > 235, `white sits at the soft edge of the key, as in the render (${alpha[3]})`);
  const blue = new Uint8ClampedArray([0, 0, 255, 255, 0, 255, 0, 255]);
  keyPixels(blue, '#0000ff'); assert.deepEqual([blue[3], blue[7]], [0, 255]);
});

test('filter paths: an apostrophe and extra colons survive both parsing levels', () => {
  // On Windows the path gets a drive letter (with its own escaped colon) in front.
  const noDrive = value => value.replace(/^[A-Za-z]\\:/, '');
  assert.equal(noDrive(filterPath("/data/O'Brien/t.txt")), "/data/O'\\\\\\''Brien/t.txt");
  assert.equal(noDrive(filterPath('/data/a:b/c.txt')), '/data/a\\:b/c.txt');
});

test('scene split: shots follow the measured cuts, flashes join their neighbour, the clip limit holds', () => {
  const shots = pro.sceneShots({ duration: 20, scenes: [4, 4.3, 9, 19.7] }, 2);
  assert.deepEqual(shots, [{ sourceIndex: 2, start: 0, end: 4 }, { sourceIndex: 2, start: 4, end: 9 }, { sourceIndex: 2, start: 9, end: 20 }]);
  assert.deepEqual(pro.sceneShots({ duration: 20, scenes: [4, 9] }, 0, { from: 3, to: 10 }).map(s => [s.start, s.end]), [[3, 4], [4, 9], [9, 10]]);
  const many = pro.sceneShots({ duration: 300, scenes: Array.from({ length: 299 }, (_, i) => i + 1) }, 0, { maxShots: 50 });
  assert.equal(many.length, 50); assert.equal(many[0].start, 0); assert.equal(many.at(-1).end, 300);
  for (let i = 1; i < many.length; i++) assert.equal(many[i].start, many[i - 1].end, 'no gaps, no overlaps');
  assert.deepEqual(pro.sceneShots({ duration: 5 }, 0), [{ sourceIndex: 0, start: 0, end: 5 }]);
});


test('ship gate: Pinterest, Snapchat and Threads vertical platform rules', () => {
  const review = { score: 100, issues: [] }, qc = { score: 100, issues: [] };
  const item = { id: 'e', revision: 3, format: 'vertical', width: 1080, height: 1920, bytes: 20 * 1024 ** 2 };
  for (const [platform, maxSeconds, loudness, maxMiB] of [
    ['pinterest', 300, -14, 100], ['snapchat', 180, -16, 1024], ['threads', 300, -14, 1024],
  ]) {
    const spec = pro.PLATFORM_SPECS[platform];
    assert.deepEqual([spec.aspect, spec.maxSeconds, spec.loudness, spec.maxMiB], ['9:16', maxSeconds, loudness, maxMiB]);
    const fit = pro.shipCheck({ review, qc, exportItem: item, revision: 3, platform, duration: 30, loudnessTarget: loudness });
    assert.deepEqual([fit.pass, fit.errors, fit.warnings, fit.tips], [true, 0, 0, 0], platform);
    assert.equal(fit.platform.id, platform);
    const long = pro.shipCheck({ review, qc, exportItem: item, revision: 3, platform, duration: maxSeconds + 10, loudnessTarget: loudness });
    assert.equal(long.pass, false);
    assert.equal(long.issues.find(i => i.code === 'PLATFORM_TOO_LONG').fix.arguments.target, maxSeconds - 1);
    assert.match(long.issues.find(i => i.code === 'PLATFORM_TOO_LONG').message, new RegExp(`${spec.name} accepts at most ${maxSeconds} s`));
  }
  const wide = pro.shipCheck({ review, qc, exportItem: { ...item, width: 1920, height: 1080 }, revision: 3, platform: 'snapchat', duration: 30, loudnessTarget: -16 });
  assert.ok(wide.issues.some(i => i.code === 'PLATFORM_ASPECT'));
  const loud = pro.shipCheck({ review, qc, exportItem: item, revision: 3, platform: 'snapchat', duration: 30, loudnessTarget: -14 });
  assert.equal(loud.issues.find(i => i.code === 'PLATFORM_LOUDNESS').fix.operations[0].options.loudnessTarget, -16);
  const big = pro.shipCheck({ review, qc, exportItem: { ...item, bytes: 150 * 1024 ** 2 }, revision: 3, platform: 'pinterest', duration: 30, loudnessTarget: -14 });
  assert.equal(big.issues.find(i => i.code === 'PLATFORM_TOO_LARGE').severity, 'error');
});

test('ship gate: grade, pass and platform rules', () => {
  const review = { score: 100, issues: [] }, qc = { score: 100, issues: [] };
  const item = { id: 'e', revision: 3, format: 'vertical', width: 1080, height: 1920, bytes: 20 * 1024 ** 2 };
  const ok = pro.shipCheck({ review, qc, exportItem: item, revision: 3, platform: 'reels', duration: 30 });
  assert.deepEqual([ok.pass, ok.grade, ok.errors, ok.warnings], [true, 'AAA', 0, 0]);
  const none = pro.shipCheck({ review, revision: 3, duration: 30 });
  assert.equal(none.pass, false); assert.equal(none.issues[0].code, 'NOT_RENDERED'); assert.match(none.next, /Fix the errors/);
  const stale = pro.shipCheck({ review, qc, exportItem: { ...item, revision: 2 }, revision: 3, duration: 30 });
  assert.equal(stale.pass, false); assert.ok(stale.issues.some(i => i.code === 'EXPORT_STALE')); assert.match(stale.next, /Render the current revision/);
  const wide = pro.shipCheck({ review, qc, exportItem: { ...item, width: 1920, height: 1080 }, revision: 3, platform: 'tiktok', duration: 700, loudnessTarget: -9 });
  assert.deepEqual(wide.issues.map(i => i.code).sort(), ['PLATFORM_ASPECT', 'PLATFORM_LOUDNESS', 'PLATFORM_TOO_LONG']);
  assert.equal(wide.pass, false); assert.deepEqual(wide.issues.find(i => i.code === 'PLATFORM_TOO_LONG').fix, { tool: 'studio_fit_duration', arguments: { target: 599 } });
  const big = pro.shipCheck({ review, qc, exportItem: { ...item, bytes: 20 * 1024 ** 2 }, revision: 3, platform: 'whatsapp', duration: 30 });
  assert.equal(big.issues.find(i => i.code === 'PLATFORM_TOO_LARGE').fix.arguments.formats[0], 'whatsapp');
  const warned = pro.shipCheck({ review: { score: 90, issues: [{ severity: 'warning', code: 'SHORT_SHOT', message: 'x', fix: { operations: [] } }] }, qc: { score: 90, issues: [{ severity: 'warning', code: 'LOUDNESS', message: 'y' }] }, exportItem: item, revision: 3, duration: 30 });
  assert.deepEqual([warned.pass, warned.grade, warned.warnings], [true, 'AA', 2]);
  assert.deepEqual(warned.issues.map(i => i.code), ['SHORT_SHOT', 'QC_LOUDNESS']);
  assert.equal(pro.gradeOf(99, 1, 0), 'B'); assert.equal(pro.gradeOf(50, 0, 0), 'C'); assert.equal(pro.gradeOf(80, 0, 3), 'A');
  // a NVENC note is not an issue
  assert.equal(pro.shipCheck({ review, qc, exportItem: item, revision: 3, duration: 30, renderWarnings: ['NVENC not available; software encoder used.'] }).issues.length, 0);
});

test('estimate: scales with pixels, calibrates on earlier renders, respects the share size limit', () => {
  const base = pro.estimateRender({ duration: 60, formats: ['landscape', 'uhd', 'whatsapp', 'stems'], presets: EXPORT_PRESETS });
  const [hd, uhd, share, stems] = base.formats;
  assert.equal(base.calibrated, false); assert.ok(uhd.seconds > hd.seconds * 2, '4K takes much longer than 1080p');
  assert.ok(share.bytes <= EXPORT_PRESETS.whatsapp.maxBytes); assert.equal(stems.note, 'WAV stems');
  assert.equal(base.totalSeconds, base.formats.reduce((s, f) => s + f.seconds, 0)); assert.ok(base.diskNeededBytes > base.totalBytes);
  const fast = pro.estimateRender({ duration: 60, formats: ['landscape'], presets: EXPORT_PRESETS, history: [{ width: 1920, height: 1080, fps: 60, duration: 30, renderSeconds: 6, bytes: 30e6, format: 'landscape' }] });
  assert.equal(fast.calibrated, true); assert.ok(Math.abs(fast.formats[0].seconds - 14) <= 1, `${fast.formats[0].seconds} s for 60 s at 5x real time`);
  assert.ok(Math.abs(fast.formats[0].bytes - 60e6) < 1e6);
  const heavy = pro.estimateRender({ duration: 60, formats: ['landscape'], presets: EXPORT_PRESETS, effects: { stabilize: true, overlays: 2, regions: 2 } });
  assert.ok(heavy.totalSeconds > base.formats[0].seconds);
  assert.match(pro.estimateRender({ duration: 1200, formats: ['uhd'], presets: EXPORT_PRESETS }).waitHint, /studio_wait with timeoutSeconds 280 about \d+ time/);
});

test('story variables: filled everywhere, typed when alone, missing ones named together', () => {
  const story = { name: 'Launch {{city}}', scenes: [{ lines: ['Hello', '*{{ city }}*'], to: '{{count}}', beats: '{{beats}}' }], style: { accent: '{{color}}' } };
  assert.deepEqual([...pro.storyVariables(story)].sort(), ['beats', 'city', 'color', 'count']);
  const { story: filled, missing } = pro.fillStory(story, { city: 'Paris', count: 1200, beats: 4, color: '#ff0000' });
  assert.deepEqual(missing, []);
  assert.deepEqual(filled, { name: 'Launch Paris', scenes: [{ lines: ['Hello', '*Paris*'], to: 1200, beats: 4 }], style: { accent: '#ff0000' } });
  assert.deepEqual(pro.fillStory(story, { city: 'Paris' }).missing.sort(), ['beats', 'color', 'count']);
  assert.equal(story.name, 'Launch {{city}}', 'the template itself is not changed');
  assert.deepEqual(pro.fillStory({ a: 'plain', n: 3 }, {}), { story: { a: 'plain', n: 3 }, missing: [] });
});

test('localise: lines by order or by index, bilingual stacks, word timings of the original are dropped', () => {
  const caps = [{ sourceIndex: 0, start: 0, end: 2, text: 'Hello world', words: [{ start: 0, end: 1, text: 'Hello' }] }, { sourceIndex: 0, start: 3, end: 5, text: 'Second line' }, { sourceIndex: 0, start: 6, end: 8, text: 'Third' }];
  const es = pro.localizeCaptions(caps, ['Hola mundo', { i: 2, text: ' Tercero\n ' }]);
  assert.deepEqual(es.captions.map(c => c.text), ['Hola mundo', 'Second line', 'Tercero']);
  assert.deepEqual([es.changed, es.untranslated], [2, 1]); assert.equal(es.captions[0].words, undefined); assert.equal(es.captions[0].start, 0);
  assert.equal(pro.localizeCaptions(caps, [{ i: 1, text: 'Zweite Zeile' }], { mode: 'bilingual' }).captions[1].text, 'Second line / Zweite Zeile');
  assert.throws(() => pro.localizeCaptions(caps, [{ i: 9, text: 'x' }]), /caption 9 does not exist/);
  assert.throws(() => pro.localizeCaptions(caps, ['']), /empty text/); assert.throws(() => pro.localizeCaptions(caps, []), /Give lines/);
});

test('tool catalog: the new tools validate, options are published once, profiles and compact answers', async () => {
  for (const name of ['retakes', 'censor', 'redact', 'scenes', 'check', 'estimate', 'convert', 'localize']) assert.ok(agentTools.some(t => t.name === `studio_${name}`), name);
  const id = '00000000-0000-0000-0000-000000000013';
  const schema = n => fullInputSchema(`studio_${n}`);
  validateArguments({ projectId: id, revision: 2, x: 0.1, y: 0.1, w: 0.2, h: 0.2, from: 1, to: 3, mode: 'pixelate' }, schema('redact'));
  assert.throws(() => validateArguments({ projectId: id, mode: 'smear' }, schema('redact')), /allowed choices: "blur", "pixelate", "box"/);
  validateArguments({ projectId: id, platform: 'tiktok' }, schema('check'));
  validateArguments({ projectId: id, format: 'gif', from: 1, to: 4, width: 480 }, schema('convert'));
  assert.throws(() => validateArguments({ projectId: id }, schema('convert')), /missing format/);
  validateArguments({ projectId: id, revision: 1, action: 'import', language: 'es', lines: ['Hola', { i: 1, text: 'Dos' }] }, schema('localize'));
  validateArguments({ story: {}, variables: { city: 'Paris', n: 3 }, rows: [{ city: 'Tokyo' }] }, schema('apply'));
  validateArguments({ projectId: id, revision: 1, operations: [{ op: 'add_overlay', sourceIndex: 1, start: 0, end: 3, at: 1, mode: 'split', position: 'left', key: 'green' }] }, schema('edit'));
  // options: one full copy (studio_update); the other tools point at it but still refuse unknown fields
  const size = n => JSON.stringify(agentTools.find(t => t.name === `studio_${n}`).inputSchema).length;
  assert.ok(size('create') < 1500 && size('style') < 1500, 'create and style no longer carry the options schema');
  assert.ok(agentTools.find(t => t.name === 'studio_update').inputSchema.properties.options.properties.regions, 'studio_update documents every option');
  await assert.rejects(() => callAgentTool('studio_create', { name: 'x', inputs: ['/a.mp4'], options: { nope: 1 } }, async () => ({})), e => e.code === 'INVALID_ARGUMENTS' && /unknown field nope/.test(e.message));
  assert.ok(JSON.stringify(agentTools).length < 90_000, `tools/list is ${JSON.stringify(agentTools).length} bytes`);
  for (const t of agentTools) { assert.ok(t.description.length <= 1024, t.name); assert.equal(typeof t.annotations.title, 'string'); }
  // profiles
  assert.equal(toolsForProfile('').length, agentTools.length); assert.equal(toolsForProfile('all').length, agentTools.length);
  const core = toolsForProfile('core');
  assert.equal(core.length, TOOL_PROFILES.core.length); assert.ok(JSON.stringify(core).length < JSON.stringify(agentTools).length * 0.6);
  assert.deepEqual(toolsForProfile('studio_render, wait,auto-edit').map(t => t.name).sort(), ['studio_auto_edit', 'studio_render', 'studio_schema', 'studio_wait']);
  assert.throws(() => toolsForProfile('render,nope'), /Unknown tool\(s\).*studio_nope/);
  // compact answers
  const health = { service: 'AI Edit Studio', version: '0.13.0' };
  const big = { id, name: 'Long', revision: 7, status: 'ready', progress: 100, message: 'ok', analyzed: true, updatedAt: 'now',
    sources: [{ name: 'a.mp4', duration: 600, hasAudio: true, file: '/a.mp4', strip: {} }], plan: { actualDuration: 500, clips: Array.from({ length: 200 }, (_, i) => ({ id: `c${i}`, sourceIndex: 0, start: i, end: i + 1 })) },
    options: { look: 'cinema', captions: Array.from({ length: 1200 }, (_, i) => ({ sourceIndex: 0, start: i / 2, end: i / 2 + 0.4, text: `caption number ${i} with some words` })), texts: [{ start: 0, text: 'T' }], regions: [{}] },
    exports: Array.from({ length: 12 }, (_, i) => ({ id: `e${i}`, format: 'landscape', revision: 7, output: `/o${i}.mp4`, duration: 500, bytes: 1, finishing: { a: 1 }, chapters: [] })) };
  const compact = compactProject(big);
  assert.ok(JSON.stringify(compact).length < 4000, `compact project is ${JSON.stringify(compact).length} bytes`);
  assert.deepEqual([compact.view, compact.revision, compact.clipCount, compact.duration, compact.counts.captions, compact.counts.regions, compact.exportCount, compact.exports.length, compact.exports.at(-1).id, compact.settings.look],
    ['summary', 7, 200, 500, 1200, 1, 12, 8, 'e11', 'cinema']);
  const api = async route => (route === '/health' ? health : route.endsWith('/projects') ? { ok: true, projects: [big] } : { ok: true, project: big, diff: { summary: 'x' } });
  assert.equal((await callAgentTool('studio_get', { projectId: id }, api)).project.options.captions.length, 1200, 'studio_get stays complete');
  assert.equal((await callAgentTool('studio_get', { projectId: id, view: 'summary' }, api)).project.view, 'summary');
  const edited = await callAgentTool('studio_edit', { projectId: id, revision: 7, operations: [{ op: 'set', clip: 0, gain: 1 }] }, api);
  assert.equal(edited.project.view, 'summary'); assert.equal(edited.diff.summary, 'x');
  assert.deepEqual(Object.keys((await callAgentTool('studio_list', {}, api)).projects[0]).slice(0, 4), ['id', 'name', 'revision', 'status']);
});

test('API timeouts: waits and measuring tools get the time the server gives them', () => {
  const id = '00000000-0000-0000-0000-000000000013';
  assert.equal(apiTimeoutMs(`/studio/projects/${id}`), 35_000);
  assert.equal(apiTimeoutMs(`/studio/projects/${id}/edit`, {}), 35_000);
  assert.equal(apiTimeoutMs(`/studio/projects/${id}/wait`, { timeoutSeconds: 280 }), 300_000);
  assert.equal(apiTimeoutMs(`/studio/projects/${id}/wait`, {}), 140_000);
  for (const route of ['qc', 'check', 'sync', 'multicam', 'music', 'publish', 'convert', 'color-match']) assert.equal(apiTimeoutMs(`/studio/projects/${id}/${route}`), 900_000, route);
  assert.equal(apiTimeoutMs('/studio/story/apply', {}), 900_000);
});

test('MCP: a ping and a read are answered while a call is still running; prompts come from the skills', { timeout: 30_000 }, async () => {
  const { spawn } = await import('node:child_process');
  const http = await import('node:http');
  // A stand-in daemon: /wait takes 2 s, everything else answers at once.
  const server = http.createServer((req, res) => {
    const reply = body => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.url === '/api/health') return reply({ ok: true, service: 'AI Edit Studio', version: '0.13.0', schemaVersion: 2 });
    if (req.url.endsWith('/wait')) return void setTimeout(() => reply({ ok: true, timedOut: true }), 2000);
    reply({ ok: true, projects: [] });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const child = spawn(process.execPath, ['mcp.mjs'], { env: { ...process.env, GAME_TRAILER_STUDIO_PORT: String(server.address().port), AI_EDIT_STUDIO_TOOLS: 'core' }, stdio: ['pipe', 'pipe', 'inherit'] });
  const got = []; let buffer = '';
  child.stdout.on('data', d => { buffer += d; let i; while ((i = buffer.indexOf('\n')) >= 0) { got.push({ at: Date.now(), ...JSON.parse(buffer.slice(0, i)) }); buffer = buffer.slice(i + 1); } });
  const send = m => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
  const until = async id => { for (let i = 0; i < 200; i++) { const m = got.find(x => x.id === id); if (m) return m; await new Promise(r => setTimeout(r, 50)); } throw new Error(`no answer to ${id}`); };
  try {
    send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
    const init = await until(1);
    assert.deepEqual(init.result.capabilities, { tools: {}, prompts: {} }); assert.match(init.result.instructions, /studio_check/);
    send({ method: 'notifications/initialized' });
    send({ id: 2, method: 'tools/call', params: { name: 'studio_wait', arguments: { projectId: '00000000-0000-0000-0000-000000000013', timeoutSeconds: 5 } } });
    send({ id: 3, method: 'ping' });
    send({ id: 4, method: 'tools/call', params: { name: 'studio_list', arguments: {} } });
    send({ id: 5, method: 'tools/list' });
    send({ id: 6, method: 'prompts/list' });
    send({ id: 7, method: 'prompts/get', params: { name: 'quality-gate', arguments: { request: 'check my reel' } } });
    const [wait, ping, list, toolList, prompts, prompt] = await Promise.all([2, 3, 4, 5, 6, 7].map(until));
    assert.ok(ping.at < wait.at && list.at < wait.at, 'the wait did not hold up the ping or the read');
    assert.deepEqual(list.result.structuredContent, { ok: true, projects: [] }); assert.equal(list.result.isError, false);
    assert.equal(toolList.result.tools.length, TOOL_PROFILES.core.length, 'AI_EDIT_STUDIO_TOOLS=core lists the core tools');
    assert.ok(prompts.result.prompts.some(p => p.name === 'viral-short') && prompts.result.prompts.length >= 6);
    assert.match(prompt.result.messages[0].content.text, /^Request: check my reel\n\nFollow this AI Edit Studio workflow/);
    // a tool outside the profile still works when called by name
    send({ id: 8, method: 'tools/call', params: { name: 'studio_queue', arguments: { action: 'list' } } });
    assert.equal((await until(8)).result.isError, false);
  } finally { child.kill(); server.close(); }
});

test('end to end: censor, redact, split, key and waveform render; the last shot stays muted; check, convert, localise', { skip: !tools.ffmpeg || !tools.ffprobe ? 'FFmpeg not installed' : false, timeout: 240_000 }, async () => {
  const studio = await import('../src/studio.mjs');
  const make = (name, args) => { const file = path.join(root, name); const r = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', ...args, file], { encoding: 'utf8' }); if (r.status !== 0) throw new Error(r.stderr); return file; };
  const main = make('main.mp4', ['-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=9', '-f', 'lavfi', '-i', 'sine=f=330:d=9', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac']);
  const green = make('green.mp4', ['-f', 'lavfi', '-i', 'color=c=0x00ff00:s=320x180:r=30:d=4', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p']);
  let p = await studio.createProject({ name: 'pro', inputs: [main, green] });
  const edit = async (operations, extra = {}) => { const r = await studio.editProject(p.id, { revision: p.revision, operations, ...extra }); if (r.project) p = r.project; return r; };
  await edit([{ op: 'replace', clips: [{ sourceIndex: 0, start: 0, end: 4 }, { sourceIndex: 0, start: 5, end: 8, gain: 0 }] },
    { op: 'add_overlay', sourceIndex: 1, start: 0, end: 2, at: 0.5, mode: 'pip', position: 'bottom-right', key: 'green' },
    { op: 'add_overlay', sourceIndex: 1, start: 2, end: 4, at: 3, mode: 'split', position: 'right' },
    { op: 'set_options', options: { waveform: 'bottom', fadeOut: 0, captions: [{ sourceIndex: 0, start: 0.5, end: 2, text: 'This is damn good' }, { sourceIndex: 0, start: 5.5, end: 7, text: 'Second line' }] } }]);
  // a change without a revision is told so, instead of a REVISION_CONFLICT that invites a retry loop
  await assert.rejects(() => studio.editProject(p.id, { operations: [{ op: 'set', clip: 0, gain: 1 }] }), e => e.code === 'INVALID_ARGUMENTS' && /revision is required/.test(e.message));
  // a no-op makes no revision
  const noop = await studio.editProject(p.id, { revision: p.revision, operations: [{ op: 'set_options', options: { waveform: 'bottom' } }] });
  assert.equal(noop.unchanged, true); assert.equal(noop.project.revision, p.revision);

  // transcript → retakes and censor
  await studio.importTranscript(p.id, { sourceIndex: 0, words: [...say('We start here. We start here now.', 0.25).map(w => ({ ...w })), { start: 3.0, end: 3.3, text: 'damn' }, { start: 3.4, end: 3.7, text: 'good.' }] });
  p = studio.projectView(await studio.getProject(p.id));
  const takes = await studio.retakesProject(p.id, { dryRun: true });
  assert.equal(takes.retakes.length, 1); assert.equal(takes.retakes[0].remove.text, 'We start here.'); assert.equal(takes.dryRun, true);
  await assert.rejects(() => studio.retakesProject(p.id, {}), e => e.code === 'INVALID_ARGUMENTS' && /revision is required/.test(e.message));
  const censored = await studio.censorProject(p.id, { revision: p.revision, mode: 'mute' });
  p = censored.project;
  assert.equal(censored.count, 1); assert.equal(censored.hits[0].word, 'd***'); assert.deepEqual(p.options.maskWords, ['damn']);
  assert.ok(Math.abs(censored.hits[0].timeline - 2.96) < 0.05, `timeline ${censored.hits[0].timeline}`);
  assert.equal((await studio.censorProject(p.id, { action: 'lists' })).current.bleeps, 1);
  const red = await studio.redactProject(p.id, { revision: p.revision, x: 0, y: 0, w: 0.5, h: 0.5, from: 0, to: 2, mode: 'box', color: '#ff00ff' });
  p = red.project; assert.equal(red.regions.length, 1);
  await assert.rejects(() => studio.redactProject(p.id, { revision: p.revision, x: 0, y: 0, w: 0.5, h: 0.5, from: 99 }), e => e.code === 'INVALID_REGION');

  // estimate, then render a preview with everything on
  const estimate = await studio.estimateProject(p.id, { formats: ['landscape', 'vertical'] });
  assert.equal(estimate.formats.length, 2); assert.ok(estimate.totalSeconds > 0 && estimate.diskNeededBytes > 0);
  await studio.exportProject(p.id, { revision: p.revision, preview: true });
  let done = await studio.waitProject(p.id, { until: 'idle', timeoutSeconds: 200 });
  assert.equal(done.project.status, 'ready', `${done.project.message} ${done.project.errorDetail ?? ''}`);
  const out = done.project.exports.at(-1);
  assert.ok(out.renderSeconds > 0, 'the render time is recorded for estimates');
  assert.equal((await studio.estimateProject(p.id, { preview: true })).calibrated, true);
  const level = (from, to) => { const r = spawnSync(tools.ffmpeg, ['-hide_banner', '-ss', String(from), '-t', String(to - from), '-i', out.output, '-af', 'volumedetect', '-f', 'null', '-'], { encoding: 'utf8' }); return Number(r.stderr.match(/mean_volume: (-?[\d.]+)/)?.[1] ?? 0); };
  assert.ok(level(0.5, 2.5) > -30, `the first shot is heard (${level(0.5, 2.5)} dB)`);
  assert.ok(level(3.05, 3.25) < -55, `the censored word is muted (${level(3.05, 3.25)} dB)`);
  assert.ok(level(4.5, 5.5) < -55, `the muted last shot is silent (${level(4.5, 5.5)} dB)`);
  assert.ok(level(6, 6.9) < -55, `…up to the very end, where loudnorm flushes one long frame (${level(6, 6.9)} dB)`);
  // the box covers the top-left quarter in magenta during 0–2 s
  const pixel = spawnSync(tools.ffmpeg, ['-v', 'error', '-ss', '1', '-i', out.output, '-frames:v', '1', '-vf', 'crop=8:8:100:100,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { encoding: 'buffer' }).stdout;
  assert.ok(pixel[0] > 200 && pixel[1] < 70 && pixel[2] > 200, `region colour ${[...pixel]}`);

  // ship gate on the preview: stale-free, but a preview is not a deliverable
  const check = await studio.checkProject(p.id, { platform: 'youtube' });
  assert.equal(check.exportId, out.id); assert.ok(check.issues.some(i => i.code === 'PREVIEW_ONLY')); assert.equal(check.errors, 0);
  assert.ok(Number.isFinite(check.measured.loudness)); assert.ok(['AAA', 'AA', 'A', 'B', 'C'].includes(check.grade));
  await assert.rejects(() => studio.checkProject(p.id, { platform: 'myspace' }), e => e.code === 'INVALID_ARGUMENTS');

  // derived files
  const gif = await studio.convertExport(p.id, { format: 'gif', from: 0, to: 2, width: 160, fps: 8 });
  assert.equal((await fs.readFile(gif.derived.file)).subarray(0, 4).toString(), 'GIF8');
  const wav = await studio.convertExport(p.id, { format: 'wav' });
  assert.ok(wav.derived.bytes > 100_000 && Math.abs(wav.derived.duration - 7) < 0.3);
  const poster = await studio.convertExport(p.id, { format: 'poster', at: 1 });
  assert.deepEqual([...(await fs.readFile(poster.derived.file)).subarray(0, 2)], [0xff, 0xd8]);
  await assert.rejects(() => studio.convertExport(p.id, { format: 'gif', from: 3, to: 3.05 }), e => e.code === 'INVALID_RANGE');

  // QC of a range render is held to the range, not to the whole edit
  await studio.renderRange(p.id, { revision: done.project.revision, from: 1, to: 3, quality: 'preview' });
  done = await studio.waitProject(p.id, { until: 'idle', timeoutSeconds: 200 });
  const rangeQc = await studio.qcExport(p.id, {});
  assert.ok(!rangeQc.issues.some(i => i.code === 'DURATION'), JSON.stringify(rangeQc.issues));

  // captions in another language land in a copy; the subtitle file of the original stays censored
  const lines = await studio.localizeProject(p.id, {});
  assert.deepEqual(lines.lines.map(l => l.text), ['This is damn good', 'Second line']);
  const es = await studio.localizeProject(p.id, { revision: done.project.revision, action: 'import', language: 'es', lines: ['Esto es muy bueno', { i: 1, text: 'Segunda línea' }] });
  assert.notEqual(es.project.id, p.id); assert.equal(es.project.name, 'pro [es]'); assert.equal(es.project.options.autoCaptions, false);
  assert.deepEqual(es.project.options.captions.map(c => c.text), ['Esto es muy bueno', 'Segunda línea']);
  assert.match((await studio.exportTimelineProject(p.id, { format: 'srt' })).content, /This is d\*\*\* good/);
  await assert.rejects(() => studio.localizeProject(p.id, { revision: done.project.revision, action: 'import', language: 'Spanish!', lines: ['x'] }), e => e.code === 'INVALID_ARGUMENTS');

  // restoring a revision from before the first proposal is refused instead of answered "restored"
  await assert.rejects(() => studio.restoreRevision(p.id, { revision: done.project.revision, toRevision: 1 }), e => e.code === 'REVISION_EMPTY');
});

test('story templates: variables, rows and missing values through the engine', async () => {
  const { storyApply } = await import('../src/studio.mjs');
  const story = { version: 'aes.story/1', name: 'Hello {{city}}', size: '720', music: { bpm: 120 }, scenes: [{ id: 'a', kind: 'title', beats: 4, lines: ['Hello', '*{{city}}*'] }, { id: 'n', kind: 'counter', beats: 4, to: '{{count}}', label: 'fans' }] };
  await assert.rejects(() => storyApply({ story, dryRun: true, variables: { city: 'Paris' } }), e => e.code === 'MISSING_VARIABLES' && /\{\{count\}\}/.test(e.message) && e.details.missing[0] === 'count');
  const one = await storyApply({ story, dryRun: true, variables: { city: 'Paris', count: 1200 } });
  assert.equal(one.name, 'Hello Paris'); assert.deepEqual(one.variables, ['city', 'count']);
  const many = await storyApply({ story, dryRun: true, variables: { count: 5 }, rows: [{ city: 'Paris' }, { city: 'Tokyo', count: 9 }] });
  assert.deepEqual(many.rows.map(r => [r.row, r.name]), [[1, 'Hello Paris'], [2, 'Hello Tokyo']]);
  await assert.rejects(() => storyApply({ story, dryRun: true, rows: [{ city: 'Paris', count: 1 }, { city: 'Oslo' }] }), e => e.code === 'MISSING_VARIABLES' && /^Row 2: the story uses \{\{count\}\}/.test(e.message));
  await assert.rejects(() => storyApply({ story, dryRun: true, rows: [] }), e => e.code === 'INVALID_ARGUMENTS');
  await assert.rejects(() => storyApply({ story, dryRun: true, variables: { city: { nested: true }, count: 1 } }), e => e.code === 'INVALID_ARGUMENTS');
  // a story without variables behaves as before
  const plain = await storyApply({ story: { ...story, name: 'Plain', scenes: [{ id: 'a', kind: 'title', beats: 4, lines: ['Hello'] }] }, dryRun: true });
  assert.equal(plain.variables, undefined); assert.equal(plain.name, 'Plain');
});

test('values outside their range are refused or reported, not quietly replaced', { skip: !tools.ffmpeg || !tools.ffprobe ? 'FFmpeg not installed' : false, timeout: 60_000 }, async () => {
  const studio = await import('../src/studio.mjs');
  const file = path.join(root, 'clamp.mp4');
  const made = spawnSync(tools.ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=12', '-f', 'lavfi', '-i', 'sine=f=330:d=12', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', file], { encoding: 'utf8' });
  assert.equal(made.status, 0, made.stderr);
  let p = await studio.createProject({ name: 'clamp', inputs: [file, file] });
  const edit = async operations => { const r = await studio.editProject(p.id, { revision: p.revision, operations }); p = r.project; return r; };
  await edit([{ op: 'replace', clips: [{ sourceIndex: 0, start: 0, end: 1 }, { sourceIndex: 0, start: 2, end: 3 }, { sourceIndex: 0, start: 4, end: 10 }] }]);
  // A 3 s transition between two 1 s shots renders as 0.5 s: the answer says so, once.
  const long = await edit([{ op: 'set', clip: 1, transition: 'fade', transitionSeconds: 3 }]);
  assert.equal(long.warnings.length, 1); assert.match(long.warnings[0], /shot 2: 3 s → 0\.5 s/);
  assert.equal((await edit([{ op: 'set', clip: 2, gain: 0.5 }])).warnings, undefined, 'an unrelated change does not repeat it');
  assert.equal((await edit([{ op: 'set', clip: 2, transition: 'fade', transitionSeconds: 0.4 }])).warnings, undefined, 'a transition that fits is silent');
  // Comments belong inside the edit.
  await assert.rejects(() => studio.commentsProject(p.id, { action: 'add', text: 'late', time: 999 }), e => e.code === 'INVALID_ARGUMENTS' && /after the end of the edit \(0–/.test(e.message));
  await assert.rejects(() => studio.commentsProject(p.id, { action: 'add', text: 'early', time: -1 }), e => e.code === 'INVALID_ARGUMENTS');
  assert.equal((await studio.commentsProject(p.id, { action: 'add', text: 'ok', time: 2 })).comment.time, 2);
  // Music drops outside the music, the same camera twice, formats on a preview.
  await assert.rejects(() => studio.musicProject(p.id, { revision: p.revision, drops: [900], duration: 4 }), e => e.code === 'INVALID_ARGUMENTS' && /between 0 and 4 s\); not 900/.test(e.message));
  await assert.rejects(() => studio.multicamProject(p.id, { revision: p.revision, cameras: [0, 0] }), e => e.code === 'INVALID_ARGUMENTS' && /twice/.test(e.message));
  await assert.rejects(() => studio.multicamProject(p.id, { revision: p.revision, cameras: [0, 7] }), e => e.code === 'INVALID_ARGUMENTS' && /source 7 does not exist/.test(e.message));
  await assert.rejects(() => studio.exportProject(p.id, { revision: p.revision, preview: true, formats: ['uhd'] }), e => e.code === 'INVALID_EXPORT' && /leave out formats/.test(e.message));
});

test.after(async () => { await fs.rm(root, { recursive: true, force: true }).catch(() => {}); });
