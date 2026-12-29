// Builds the installer for this computer's system. The version is that of the engine (../package.json).
//   node build.mjs [--arch x64|arm64]      → desktop/dist/
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, Arch, Platform } from 'electron-builder';
import { prepare } from './prepare.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf('--arch'), arch = i < 0 ? process.arch : process.argv[i + 1];
const { version } = JSON.parse(await fs.readFile(path.join(HERE, '..', 'package.json'), 'utf8'));
await prepare({ arch });
const system = { win32: 'WINDOWS', darwin: 'MAC', linux: 'LINUX' }[process.platform];
const files = await build({
  projectDir: HERE, publish: 'never',
  targets: Platform[system].createTarget(process.platform === 'linux' ? 'dir' : undefined, Arch[arch]),
  config: { extends: 'electron-builder.yml', extraMetadata: { version } },
});
console.log(files.join('\n'));
if (process.platform === 'darwin') {
  // Apple chips refuse an app without a valid signature, also a free ("ad-hoc") one.
  const app = path.join(HERE, 'dist', arch === 'arm64' ? 'mac-arm64' : 'mac', 'AI Edit Studio.app');
  execFileSync('codesign', ['--verify', '--deep', '--strict', app], { stdio: 'inherit' });
}
