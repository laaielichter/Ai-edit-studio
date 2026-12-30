// Runs the engine (server.mjs) next to the window. Electron is its own Node here (ELECTRON_RUN_AS_NODE), so
// nothing has to be installed. An engine that an agent started earlier is used as it is when it is the same version.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const sleep = ms => new Promise(r => setTimeout(r, ms));

export async function health(port, timeoutMs = 1000) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(timeoutMs) });
    const body = await r.json();
    return body?.ok === true && body.service === 'AI Edit Studio' ? body : null;
  } catch { return null; }
}

/** An app started from the Dock or the Start menu does not get the PATH of a terminal; agent programs are often there. */
export function wholePath(env = process.env, platform = process.platform, home = os.homedir()) {
  const extra = platform === 'win32' ? [path.join(home, '.local', 'bin'), path.join(env.APPDATA ?? path.join(home, 'AppData', 'Roaming'), 'npm')]
    : [path.join(home, '.local', 'bin'), path.join(home, '.claude', 'local'), '/opt/homebrew/bin', '/usr/local/bin'];
  const have = String(env.PATH ?? env.Path ?? '').split(path.delimiter).filter(Boolean);
  return [...have, ...extra.filter(d => !have.includes(d))].join(path.delimiter);
}

export async function startEngine({ engineDir, port, version, logFile, env = {} }) {
  const running = await health(port) ?? await health(port, 10_000); // the second time for a busy computer
  if (running?.version === version) return { owned: false, health: running, stop: async () => {} };
  if (running) {
    // An older or newer engine on our port. It tells its process id since 0.20; two engines on one data folder would
    // write over each other, so it is replaced and never joined by a second one.
    if (!Number.isInteger(running.pid)) throw Object.assign(new Error(`AI Edit Studio ${running.version} is already running on this computer.`), { code: 'OTHER_VERSION', version: running.version });
    try { process.kill(running.pid); } catch { /* it just stopped */ }
    for (let i = 0; i < 100 && await health(port, 300); i += 1) await sleep(200);
  }
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const log = fs.openSync(logFile, 'a');
  const { PATH: _a, Path: _b, ...withoutPath } = process.env; // Windows knows the same variable by two spellings
  const child = spawn(process.execPath, [path.join(engineDir, 'server.mjs')], {
    cwd: engineDir, windowsHide: true, stdio: ['ignore', log, log],
    env: { ...withoutPath, ...env, PATH: wholePath(), ELECTRON_RUN_AS_NODE: '1', GAME_TRAILER_STUDIO_PORT: String(port) },
  });
  fs.closeSync(log);
  let ended = null;
  child.once('error', e => { ended = e.message; });
  child.once('exit', code => { ended ??= `exit code ${code}`; });
  for (let i = 0; i < 150; i += 1) {
    const now = await health(port, 500);
    if (now && now.pid === child.pid) return { owned: true, health: now, child, stop: () => stopChild(child) };
    if (ended) {
      const tail = fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).slice(-6).join('\n');
      throw new Error(`The engine stopped while starting (${ended}).\n\n${tail}`);
    }
    await sleep(200);
  }
  child.kill();
  throw new Error(`The engine did not answer. See ${logFile}`);
}

async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode) return;
  const gone = new Promise(r => child.once('exit', r));
  child.kill('SIGTERM');
  await Promise.race([gone, sleep(5000).then(() => child.kill('SIGKILL'))]);
}
