// Fills desktop/engine/ with what the app carries inside: the same runtime files as the release zip, plus FFmpeg
// and (on a Mac, when WHISPER_CLI names a built binary) whisper.cpp. The engine finds both in its own tools/ folder.
//   node prepare.mjs [--arch x64|arm64] [--platform win32|darwin|linux] [--no-tools]
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { releaseFileList } from '../tools/build-release.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.dirname(HERE), OUT = path.join(HERE, 'engine');

async function findFiles(dir, wanted, found = []) {
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) await findFiles(full, wanted, found); else if (wanted(e.name)) found.push(full);
  }
  return found;
}

/** Downloads the pinned FFmpeg for this target, checks its checksum and keeps only the programs and their libraries. */
async function addFfmpeg(target) {
  const pin = JSON.parse(await fs.readFile(path.join(HERE, 'tools.json'), 'utf8')).ffmpeg[target];
  if (!pin) { console.log(`No bundled FFmpeg for ${target}; the app uses the one on this computer.`); return; }
  const response = await fetch(pin.url);
  if (!response.ok) throw new Error(`FFmpeg download failed (${response.status}): ${pin.url}`);
  const data = Buffer.from(await response.arrayBuffer()), sum = createHash('sha256').update(data).digest('hex');
  if (sum !== pin.sha256) throw new Error(`FFmpeg checksum is ${sum}, expected ${pin.sha256}`);
  const work = await fs.mkdtemp(path.join(os.tmpdir(), 'aes-ffmpeg-'));
  try {
    const name = path.basename(new URL(pin.url).pathname);
    await fs.writeFile(path.join(work, name), data);
    // bsdtar on Windows and macOS reads both .zip and .tar.xz. On Windows, name it: Git's own tar cannot read a zip.
    const tar = process.platform === 'win32' ? path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    if (process.platform === 'linux' && name.endsWith('.zip')) execFileSync('unzip', ['-q', name], { cwd: work });
    else execFileSync(tar, ['-xf', name], { cwd: work });
    const bin = path.join(OUT, 'tools', 'ffmpeg', 'bin');
    await fs.mkdir(bin, { recursive: true });
    for (const file of await findFiles(work, n => /^(ffmpeg|ffprobe)(\.exe)?$|\.dll$/i.test(n))) {
      await fs.copyFile(file, path.join(bin, path.basename(file)));
      await fs.chmod(path.join(bin, path.basename(file)), 0o755);
    }
    await fs.writeFile(path.join(OUT, 'tools', 'ffmpeg', 'SOURCE.txt'),
      `FFmpeg is a separate program under the GNU General Public License, version 3 or later.\nThis build: ${pin.url}\nSource code: https://ffmpeg.org/download.html and the build project named in the address above.\nLicense text: https://www.gnu.org/licenses/gpl-3.0.html\n`);
  } finally { await fs.rm(work, { recursive: true, force: true }); }
}

async function addWhisper(file) {
  const dir = path.join(OUT, 'tools', 'whisper');
  await fs.mkdir(dir, { recursive: true });
  await fs.copyFile(file, path.join(dir, 'whisper-cli'));
  await fs.chmod(path.join(dir, 'whisper-cli'), 0o755);
}

export async function prepare({ platform = process.platform, arch = process.arch, tools = true } = {}) {
  await fs.rm(OUT, { recursive: true, force: true });
  for (const file of await releaseFileList()) {
    await fs.mkdir(path.join(OUT, path.dirname(file)), { recursive: true });
    await fs.copyFile(path.join(ROOT, file), path.join(OUT, file));
  }
  if (tools) await addFfmpeg(`${platform}-${arch}`);
  if (tools && process.env.WHISPER_CLI) await addWhisper(process.env.WHISPER_CLI);
  // The app icon: one source picture, in the sizes electron-builder asks for.
  await fs.mkdir(path.join(HERE, 'build'), { recursive: true });
  await fs.copyFile(path.join(ROOT, 'public', 'brand', 'icon.png'), path.join(HERE, 'build', 'icon.png'));
  return OUT;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const value = flag => { const i = process.argv.indexOf(flag); return i < 0 ? undefined : process.argv[i + 1]; };
  console.log(`Engine ready in ${await prepare({ platform: value('--platform'), arch: value('--arch'), tools: !process.argv.includes('--no-tools') })}`);
}
