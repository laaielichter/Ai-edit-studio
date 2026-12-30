// Starts the real app and uses it like a person: open footage from disk, get an edit, render it. Then it talks to the
// app's own MCP server like an agent, and closes the app. Ends with exit code 1 when anything is wrong.
//   node smoke.mjs [path to the installed app's program]      (without a path: the source, needs `npm run prepare-engine`)
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright-core';

const HERE = path.dirname(fileURLToPath(import.meta.url)), packaged = process.argv[2] ? path.resolve(process.argv[2]) : null;
const program = packaged ?? createRequire(import.meta.url)('electron');
const engine = !packaged ? path.join(HERE, 'engine') : path.join(path.dirname(packaged), process.platform === 'darwin' ? '../Resources/engine' : 'resources/engine');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'aes app smoke ')), port = 32990, exe = process.platform === 'win32' ? '.exe' : '';
const env = { ...process.env, GAME_TRAILER_STUDIO_PORT: String(port), GAME_TRAILER_STUDIO_DATA_ROOT: path.join(work, 'projects'), AI_EDIT_STUDIO_APP_DATA: path.join(work, 'app'), AI_EDIT_STUDIO_NO_UPDATE: '1' };
const bundled = path.join(engine, 'tools', 'ffmpeg', 'bin', `ffmpeg${exe}`), ffmpeg = fs.existsSync(bundled) ? bundled : 'ffmpeg';
const step = text => console.log(`✓ ${text}`);
const check = (value, text) => { if (!value) throw new Error(text); step(text); };

const clips = [1, 2].map(n => {
  const file = path.join(work, `clip ${n}.mp4`);
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=s=1280x720:r=30:d=6,hue=h=${n * 90}`, '-f', 'lavfi', '-i', `sine=f=${n * 220}:d=6`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file]);
  return file;
});
if (packaged && process.platform !== 'linux') {
  check(ffmpeg === bundled, 'FFmpeg is inside the app');
  const has = what => execFileSync(ffmpeg, ['-hide_banner', what], { encoding: 'utf8' });
  check(/ libx264 /.test(has('-encoders')) && / libx265 /.test(has('-encoders')) && / drawtext /.test(has('-filters')) && / lut3d /.test(has('-filters')), 'FFmpeg can make H.264 and HDR, text and colour');
}

// The first start of the Intel app on an Apple chip takes a minute or two on GitHub's Macs: Rosetta translates all of it first.
const START = 300_000;
const app = await _electron.launch({ executablePath: program, args: [...(packaged ? [] : [HERE]), ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...clips], env, timeout: START });
try {
  const page = await app.firstWindow({ timeout: START });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.waitForSelector('#create-dialog[open]', { timeout: START });
  check((await page.locator('#selected-files').innerText()).includes('clip 2.mp4'), 'footage given to the app opens the new project window');
  check(await page.inputValue('#new-name') === 'clip 1', 'the project gets the name of the footage');
  await page.click('#create-submit');
  await page.waitForFunction(() => document.querySelector('#preview') && !document.querySelector('#preview').disabled && document.querySelectorAll('.timeline [data-clip], .timeline .clip').length > 0, null, { timeout: START });
  step('analysis made a first edit');
  await page.screenshot({ path: path.join(HERE, 'dist-smoke.png') });
  await page.click('#preview');
  let project;
  for (let i = 0; i < 240 && !project?.exports?.length; i += 1) {
    await new Promise(r => setTimeout(r, 500));
    const { projects } = await (await fetch(`http://127.0.0.1:${port}/api/studio/projects`)).json();
    project = (await (await fetch(`http://127.0.0.1:${port}/api/studio/projects/${projects[0].id}`)).json()).project;
    if (project.status === 'failed') throw new Error(project.message);
  }
  check(fs.statSync(project.exports[0].output).size > 10_000, 'the preview is rendered');
  check(project.sources.every(s => !s.file.includes('imports')), 'the footage was linked, not copied');
  const health = await (await fetch(`http://127.0.0.1:${port}/api/health`)).json();
  const { dependencies } = await (await fetch(`http://127.0.0.1:${port}/api/doctor`)).json();
  check(health.version === JSON.parse(fs.readFileSync(path.join(engine, 'package.json'), 'utf8')).version, `engine ${health.version} runs`);
  console.log(`  FFmpeg ${dependencies.ffmpeg.version} · encoder ${dependencies.encoder.status}`);
  await mcp(); 
  check(!errors.length, `no errors in the page${errors.length ? `: ${errors.join(' | ')}` : ''}`);
} catch (e) {
  const log = path.join(work, 'app', 'engine.log');
  console.error(fs.existsSync(log) ? fs.readFileSync(log, 'utf8').slice(-3000) : 'no engine log');
  await app.close().catch(() => {}); throw e;
}
await app.close();
let up = true;
for (let i = 0; i < 40 && up; i += 1) { up = await fetch(`http://127.0.0.1:${port}/api/health`).then(() => true, () => false); if (up) await new Promise(r => setTimeout(r, 250)); }
check(!up, 'closing the app closes the engine');

/** What an agent's configuration starts: the app's program as Node, with the MCP file inside the app. */
async function mcp() {
  const child = spawn(program, [path.join(engine, 'mcp.mjs')], { env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = []; let rest = '';
  child.stdout.on('data', d => { const parts = (rest + d).split('\n'); rest = parts.pop(); lines.push(...parts.filter(Boolean).map(l => JSON.parse(l))); });
  const ask = async (id, method, params) => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
    for (let i = 0; i < 100; i += 1) { const hit = lines.find(l => l.id === id); if (hit) return hit; await new Promise(r => setTimeout(r, 100)); }
    throw new Error(`MCP did not answer ${method}`);
  };
  await ask(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } });
  child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
  const { result } = await ask(2, 'tools/list', {});
  const list = await ask(3, 'tools/call', { name: 'studio_list', arguments: {} });
  child.stdin.end(); child.kill();
  check(result.tools.length > 60 && !list.result.isError, `an agent gets ${result.tools.length} tools and sees the project`);
}
