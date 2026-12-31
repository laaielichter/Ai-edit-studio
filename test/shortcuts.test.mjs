import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { matchesShortcut } from '../public/shortcuts.js';
import { NL } from '../public/i18n.js';

const html = await fs.readFile(new URL('../public/index.html', import.meta.url), 'utf8');
const dialog = html.match(/<dialog id="shortcuts-dialog">[\s\S]*?<\/dialog>/)[0];
const rows = [...dialog.matchAll(/<h4>(.*?)<\/h4><dl>(.*?)<\/dl>/g)].flatMap(([, group, list]) =>
  [...list.matchAll(/<dt>(.*?)<\/dt><dd>(.*?)<\/dd>/g)].map(([, keys, text]) => ({ group, keys, text })));
const find = (query, say = text => text) => rows.filter(r => matchesShortcut(query, r.keys, say(r.text), say(r.group))).map(r => r.keys);

test('the shortcut search finds rows by text, key and group', () => {
  assert.equal(find('').length, rows.length); assert.equal(find('  ').length, rows.length);
  assert.deepEqual(find('split'), ['S']); assert.deepEqual(find('MARKER'), ['M']);
  assert.deepEqual(find('ctrl'), ['Ctrl + Z / Shift + Z', 'Ctrl + S', 'Ctrl + Enter']);
  assert.deepEqual(find('playhead trim'), ['Q / W'], 'every word has to match, in any order');
  assert.deepEqual(find('marking'), rows.filter(r => r.group === 'Marking').map(r => r.keys));
  assert.deepEqual(find('no such shortcut'), []);
  assert.ok(matchesShortcut('cafe', 'Café') && matchesShortcut('CAFÉ', 'cafe'));
});

test('the shortcut search works in Dutch', () => {
  const dutch = text => NL[text] ?? text;
  assert.deepEqual(find('splitsen', dutch), ['S']); assert.deepEqual(find('ongedaan', dutch), ['Ctrl + Z / Shift + Z']);
  for (const [, text] of dialog.matchAll(/(?:placeholder|aria-label)="(.*?)"/g)) assert.ok(NL[text], text);
  assert.ok(NL['Nothing found.']);
});
