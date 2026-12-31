// `node cli.mjs doctor` for people: is everything there, and if not, what to do about it.
// Agents use `doctor --json` (cli.mjs) or studio_doctor, which give the raw numbers.
import { ffmpegInstallHint, hardwareEncoders, inspectFfmpeg } from './ffmpeg.mjs';
import { DATA_ROOT, ensureDataRoot } from './paths.mjs';
import { speechStatus } from './transcribe.mjs';

const OTHER_FOLDER = 'or set GAME_TRAILER_STUDIO_DATA_ROOT to another folder';

/** Every part on its own, so that a missing FFmpeg does not hide the rest: [{ name, status: ok|failed|optional, detail, fix? }]. */
export async function checkSetup({
  node = process.versions.node, platform = process.platform, dataRoot = DATA_ROOT,
  ffmpeg = () => inspectFfmpeg({ smokeTest: true }), encoders = hardwareEncoders, storage = () => ensureDataRoot(2 * 1024 ** 3), speech = speechStatus,
} = {}) {
  const checks = [];
  const add = (name, status, detail, fix) => checks.push({ name, status, detail, ...(status === 'ok' ? {} : { fix }) });

  add('Node', Number(node.split('.')[0]) >= 20 ? 'ok' : 'failed', node, 'Install Node 20 or newer from https://nodejs.org');

  const info = await ffmpeg().catch(error => ({ error }));
  if (info.error) {
    const missing = info.error.code === 'DEPENDENCY_MISSING';
    add('FFmpeg', 'failed', missing ? 'not found' : info.error.message, ffmpegInstallHint(platform));
    add('Encoder', 'failed', 'needs FFmpeg', 'Install FFmpeg first, then run this again.');
  } else {
    const cannot = [['drawtext', 'text'], ['ass', 'captions'], ['xfade', 'transitions']].filter(([filter]) => !info.capabilities[filter]).map(([, what]) => what);
    const version = info.version.match(/version (\S+)/)?.[1] ?? info.version;
    add('FFmpeg', cannot.length ? 'failed' : 'ok', cannot.length ? `${version} cannot make ${cannot.join(', ')}` : `${version} (${info.tools.ffmpeg})`, ffmpegInstallHint(platform));

    const works = info.capabilities.nvencReady || info.capabilities.libx264;
    const name = (await encoders(info.tools).catch(() => [])).find(e => e.id === info.encoder)?.name ?? 'libx264 (software)';
    add('Encoder', works ? 'ok' : 'failed', works ? [name, info.encoderNote].filter(Boolean).join(' — ') : 'this FFmpeg has no H.264 encoder that works here', ffmpegInstallHint(platform));
  }

  const disk = await storage().catch(error => ({ error }));
  if (!disk.error) add('Storage', 'ok', `${disk.path} (${Math.floor(disk.freeBytes / 1024 ** 3)} GB free)`);
  else if (disk.error.code === 'INSUFFICIENT_FREE_SPACE') add('Storage', 'failed', `less than 2 GB free in ${dataRoot}`, `Free up some space, ${OTHER_FOLDER}.`);
  else add('Storage', 'failed', `${dataRoot} cannot be used`, `Check that the drive is there and that you may write to it, ${OTHER_FOLDER}.`);

  const heard = await speech().catch(error => ({ ready: false, setup: error.message }));
  add('Speech', heard.ready ? 'ok' : 'optional', heard.ready ? `${heard.engine}, ${heard.models.map(m => m.name).join(', ')}` : 'not installed (optional, for transcripts and automatic captions)', heard.setup);

  return { ok: !checks.some(c => c.status === 'failed'), checks };
}

export function formatSetup({ ok, checks }) {
  const icon = { ok: '✔', failed: '✖', optional: '–' };
  const lines = checks.flatMap(c => [`${icon[c.status]} ${c.name.padEnd(9)} ${c.detail}`, ...(c.fix ? [`${' '.repeat(12)}${c.fix}`] : [])]);
  return `AI Edit Studio — doctor\n\n${lines.join('\n')}\n\n${ok ? 'Ready.' : 'Fix what has a ✖ and run this again.'} For every detail: node cli.mjs doctor --json\n`;
}
