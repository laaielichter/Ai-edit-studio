import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { DEFAULT_PORT, createStudioServer, httpStatus } from '../server.mjs';

// Codes for a named thing that does not exist must map to 404.
const NOT_FOUND = [
  'PROJECT_NOT_FOUND',
  'REVISION_NOT_FOUND',
  'STYLE_NOT_FOUND',
  'EXPORT_NOT_FOUND',
  'SECTION_NOT_FOUND',
  'COMMENT_NOT_FOUND',
  'BUILD_NOT_FOUND',
  'BRAND_NOT_FOUND',
  'RECIPE_NOT_FOUND',
  'RUN_NOT_FOUND',
  'UNKNOWN_TOOL',
  // pre-existing 404 codes must keep working
  'JOB_NOT_FOUND',
  'PROCESS_NOT_FOUND',
  'ROUTE_NOT_FOUND',
];

// About a local file path the caller sent in the body — must stay 400.
const STAYS_400 = ['FILE_NOT_FOUND', 'MUSIC_NOT_FOUND', 'LUT_NOT_FOUND'];

test('named-thing-not-found codes give 404', () => {
  for (const code of NOT_FOUND) {
    assert.equal(httpStatus(code), 404, `${code} should be 404`);
  }
});

test('local file path codes stay 400', () => {
  for (const code of STAYS_400) {
    assert.equal(httpStatus(code), 400, `${code} should stay 400`);
  }
});

test('existing non-400 mappings do not change', () => {
  assert.equal(httpStatus('METHOD_NOT_ALLOWED'), 405);
  assert.equal(httpStatus('BODY_TOO_LARGE'), 413);
  assert.equal(httpStatus('CAPTURE_ACTIVE'), 409);
  assert.equal(httpStatus('OUTPUT_EXISTS'), 409);
  assert.equal(httpStatus('REVISION_CONFLICT'), 409);
  assert.equal(httpStatus('ENGINE_BUSY'), 409);
  assert.equal(httpStatus('PROJECT_BUSY'), 409);
});

test('any other code still gives 400', () => {
  assert.equal(httpStatus('SOME_UNKNOWN_CODE'), 400);
});

test('a call without a usable name says what arrived and shows a correct call', async () => {
  // Listens on a free port. The Host header names the default port, because the server checks it.
  const server = createStudioServer();
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const call = body => new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port: server.address().port, path: '/api/agent/call', method: 'POST', headers: { Host: `127.0.0.1:${DEFAULT_PORT}`, 'Content-Type': 'application/json' } }, async response => {
      try { let text = ''; for await (const chunk of response) text += chunk; resolve({ status: response.statusCode, error: JSON.parse(text).error }); } catch (error) { reject(error); }
    });
    request.on('error', reject); request.end(JSON.stringify(body));
  });
  try {
    for (const [body, received] of [
      [{ tool: 'studio_list', arguments: {} }, 'Received: tool, arguments.'],
      [{ name: 7 }, 'Received: name.'],
      [{}, 'Received: no fields.'],
    ]) {
      const { status, error } = await call(body);
      assert.equal(status, 400); assert.equal(error.code, 'INVALID_REQUEST');
      assert.ok(error.message.includes(received), error.message);
      const example = JSON.parse(error.message.match(/\{.*\}/)[0]);
      assert.deepEqual(example, { name: 'studio_list', arguments: {} });
    }
    // Long or many field names do not make a long message, and values are never repeated.
    const { error } = await call({ secret: 'do-not-repeat', ...Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`${i}-${'x'.repeat(500)}`, 1])) });
    assert.ok(error.message.length < 600, `${error.message.length} characters`); assert.ok(!error.message.includes('do-not-repeat'));
    // Line breaks, terminal colours and invisible characters in a field name are written out, so the message stays readable.
    const odd = await call({ 'name\u200b': 'studio_list', 'line\nbreak': 1, '\u001b[31mred': 1, 'a\u202eb': 1, '\u0000\u007f': 1 });
    assert.equal(odd.status, 400);
    assert.ok(odd.error.message.includes(String.raw`Received: name\u200b, line\u000abreak, \u001b[31mred, a\u202eb, \u0000\u007f.`), odd.error.message);
    const many = await call(Object.fromEntries(Array.from({ length: 50 }, (_, i) => [String.fromCharCode(1 + i % 8).repeat(100 + i), 1])));
    assert.ok(many.error.message.length < 600, `${many.error.message.length} characters`);
  } finally { await new Promise(resolve => server.close(resolve)); }
});
