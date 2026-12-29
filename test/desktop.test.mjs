import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { wholePath } from '../desktop/engine-process.mjs';

const read = file => fs.readFile(new URL(`../${file}`, import.meta.url), 'utf8');

test('every download link names an installer that the build makes and the release checks', async () => {
  const [builder, build, release] = await Promise.all(['desktop/electron-builder.yml', '.github/workflows/desktop.yml', '.github/workflows/release.yml'].map(read));
  assert.match(builder, /artifactName: AI-Edit-Studio-Windows\.\$\{ext\}/);
  assert.match(builder, /artifactName: AI-Edit-Studio-Mac-\$\{arch\}\.\$\{ext\}/);
  const made = ['AI-Edit-Studio-Windows.exe', 'AI-Edit-Studio-Mac-arm64.dmg', 'AI-Edit-Studio-Mac-x64.dmg'];
  for (const name of [...made, 'latest.yml']) assert.ok(release.includes(name), `release.yml does not check ${name}`);
  assert.match(build, /for arch in arm64 x64/);
  for (const page of ['README.md', 'INSTALL.md', 'docs/README.nl.md', 'docs/site/index.html']) {
    const links = [...(await read(page)).matchAll(/releases\/latest\/download\/([\w.-]+)/g)].map(m => m[1]);
    assert.deepEqual([...new Set(links)].sort(), [...made].sort(), page);
  }
});

test('the programs inside the app are pinned by checksum', async () => {
  const { ffmpeg, whisper } = JSON.parse(await read('desktop/tools.json'));
  assert.deepEqual(Object.keys(ffmpeg).sort(), ['darwin-arm64', 'darwin-x64', 'win32-x64']);
  for (const pin of Object.values(ffmpeg)) { assert.match(pin.url, /^https:\/\/github\.com\//); assert.match(pin.sha256, /^[0-9a-f]{64}$/); }
  assert.match(whisper.commit, /^[0-9a-f]{40}$/);
});

test('an app that is not started from a terminal still finds the programs of agents', () => {
  const found = wholePath({ PATH: ['/usr/bin', '/usr/local/bin'].join(path.delimiter) }, 'darwin', '/Users/a').split(path.delimiter);
  assert.deepEqual(found.slice(0, 2), ['/usr/bin', '/usr/local/bin'], 'the existing order stays');
  assert.ok(found.includes('/opt/homebrew/bin') && found.includes(path.join('/Users/a', '.local', 'bin')));
  assert.equal(new Set(found).size, found.length);
});
