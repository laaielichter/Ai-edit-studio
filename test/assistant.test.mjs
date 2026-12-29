// The assistant in the editor, against stand-ins: a server that speaks the OpenAI chat format, one that speaks the
// Claude API, and a program called "claude" that answers like Claude Code. No real model and no network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'aes-assistant-'));
process.env.GAME_TRAILER_STUDIO_DATA_ROOT = root;
process.env.GAME_TRAILER_STUDIO_ALLOW_CUSTOM_DRIVE = '1';
for (const name of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'OPENROUTER_API_KEY']) delete process.env[name];
const { assistantStatus, saveAssistantSettings, sendChat, stopChat, clearChat, chatView, PRESETS } = await import('../src/assistant.mjs');
const { nodeRuntime } = await import('../src/runtime.mjs');
const { codexBlock } = await import('../src/integrations.mjs');
const { install } = await import('../src/install.mjs');
test.after(() => fs.rm(root, { recursive: true, force: true }));

const ID = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function server(answers) {
  const seen = [];
  const s = http.createServer(async (req, res) => {
    let body = ''; for await (const c of req) body += c;
    const json = (status, value) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(value)); };
    if (req.url.endsWith('/models')) return json(200, { data: [{ id: 'small-model' }] });
    seen.push({ url: req.url, headers: req.headers, body: JSON.parse(body) });
    const answer = answers[Math.min(seen.length, answers.length) - 1];
    if (answer === 'hang') return;
    json(answer.status ?? 200, answer.body ?? answer);
  });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  test.after(() => { s.closeAllConnections(); s.close(); });
  return { seen, base: `http://127.0.0.1:${s.address().port}` };
}
function project() {
  const calls = []; let revision = 3;
  return { calls, call: async (name, args) => {
    calls.push([name, args]);
    if (name === 'studio_edit') { revision += 1; return { revision }; }
    if (name === 'studio_storyboard') return { storyboard: { imageBase64: 'QUJD', times: [1, 2] } };
    return { clips: [] };
  }, revision: async () => revision, changed() {} };
}
async function finished(id) { for (let i = 0; i < 200; i += 1) { if (!chatView(id).running) return chatView(id); await new Promise(r => setTimeout(r, 20)); } throw new Error('still running'); }
const roles = chat => chat.messages.map(m => m.role);
const openAi = (content, ...calls) => ({ choices: [{ message: { role: 'assistant', content, ...(calls.length ? { tool_calls: calls.map(([name, args], i) => ({ id: `c${i}`, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } })) } : {}) } }] });

test('OpenAI format: tools run on the open project, pictures follow, the turn ends with the change to undo', async () => {
  const s = await server([openAi('', ['studio_storyboard', {}]), openAi('Moving it.', ['studio_edit', { projectId: ID(1), revision: 3, summary: 'Hook first', operations: [] }]), openAi('<think>hm</think>Done: the hook is first.')]);
  await saveAssistantSettings({ provider: 'custom', baseUrl: `${s.base}/v1/`, model: 'small-model' });
  const p = project();
  await sendChat(ID(1), { text: 'Hook first please' }, p);
  const chat = await finished(ID(1));
  assert.deepEqual(roles(chat), ['user', 'tool', 'assistant', 'tool', 'assistant', 'changes']);
  assert.equal(p.calls[0][1].projectId, ID(1), 'a missing project id is the open project');
  assert.equal(chat.messages[3].text, 'Hook first'); assert.equal(chat.messages[3].status, 'done');
  assert.equal(chat.messages.at(-2).text, 'Done: the hook is first.');
  assert.deepEqual([chat.messages.at(-1).from, chat.messages.at(-1).to], [3, 4]);
  const second = s.seen[1].body.messages;
  assert.equal(second.at(-2).role, 'tool'); assert.ok(!second.at(-2).content.includes('QUJD'), 'no picture data in the text');
  assert.match(second.at(-1).content[1].image_url.url, /^data:image\/jpeg;base64,QUJD$/);
  assert.ok(JSON.stringify(s.seen[0].body.tools).length < 30_000, 'a local model gets a short tool list');
  await sendChat(ID(1), { text: 'Thanks' }, p); await finished(ID(1));
  assert.ok(s.seen[3].body.messages.length > second.length, 'the next question continues the conversation');
});

test('OpenAI format: broken arguments, other projects and unknown tools come back as errors, not as actions', async () => {
  const s = await server([openAi('', ['studio_edit', '{"projectId":'], ['studio_edit', { projectId: ID(9) }], ['rm_rf', {}]), openAi('Sorry.')]);
  await saveAssistantSettings({ provider: 'custom', baseUrl: `${s.base}/v1`, model: 'm' });
  const p = project();
  await sendChat(ID(2), { text: 'x' }, p);
  const chat = await finished(ID(2));
  assert.equal(p.calls.length, 0); assert.deepEqual(chat.messages.slice(1, 4).map(m => m.status), ['failed', 'failed', 'failed']);
  assert.equal(chat.messages.some(m => m.role === 'changes'), false);
});

test('a model that cannot see gets the text only', async () => {
  const s = await server([openAi('', ['studio_storyboard', {}]), { status: 400, body: { error: { message: 'image input is not supported' } } }, openAi('Looked at the numbers.')]);
  await saveAssistantSettings({ provider: 'custom', baseUrl: `${s.base}/v1`, model: 'm' });
  await sendChat(ID(3), { text: 'look' }, project());
  assert.equal((await finished(ID(3))).messages.at(-1).text, 'Looked at the numbers.');
  assert.ok(s.seen[2].body.messages.every(m => typeof m.content === 'string'));
});

test('stop ends the turn; a second message while it works is refused; clear forgets', async () => {
  const s = await server(['hang']);
  await saveAssistantSettings({ provider: 'custom', baseUrl: `${s.base}/v1`, model: 'm' });
  await sendChat(ID(4), { text: 'x' }, project());
  await assert.rejects(sendChat(ID(4), { text: 'y' }, project()), { code: 'ENGINE_BUSY' });
  while (!s.seen.length) await new Promise(r => setTimeout(r, 10));
  stopChat(ID(4));
  assert.equal((await finished(ID(4))).messages.at(-1).stopped, true);
  assert.deepEqual(clearChat(ID(4)).messages, []);
});

test('Claude API: thinking blocks go back unchanged, results in one message with the picture, a refusal is told', async () => {
  const thinking = { type: 'thinking', thinking: '', signature: 'sig' };
  const s = await server([{ stop_reason: 'tool_use', content: [thinking, { type: 'tool_use', id: 'a', name: 'studio_storyboard', input: {} }, { type: 'tool_use', id: 'b', name: 'studio_timeline', input: {} }] },
    { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Looks good.' }] }, { stop_reason: 'refusal', content: [] }]);
  const own = PRESETS.anthropic.baseUrl;
  assert.equal(own, 'https://api.anthropic.com');
  const real = globalThis.fetch;
  globalThis.fetch = (url, init) => real(String(url).replace(own, s.base), init);
  try {
    await saveAssistantSettings({ provider: 'anthropic', apiKey: 'sk-test-12345678' });
    await sendChat(ID(5), { text: 'look' }, project());
    assert.equal((await finished(ID(5))).messages.at(-1).text, 'Looks good.');
    assert.equal(s.seen[0].headers['x-api-key'], 'sk-test-12345678');
    const { messages, model } = s.seen[1].body;
    assert.equal(model, 'claude-opus-5-6');
    assert.deepEqual(messages[1].content[0], thinking);
    assert.deepEqual(messages[2].content.map(r => r.tool_use_id), ['a', 'b']); assert.equal(messages[2].content[0].content[1].type, 'image');
    await sendChat(ID(5), { text: 'again' }, project());
    assert.match((await finished(ID(5))).messages.at(-1).text, /declined/);
  } finally { globalThis.fetch = real; }
});

test('settings: keys are never shown, stay with their server, and online servers need https', async () => {
  const status = await saveAssistantSettings({ provider: 'openai', apiKey: 'sk-secret-abcdefgh' });
  assert.ok(!JSON.stringify(status).includes('sk-secret')); assert.equal(status.providers.find(p => p.id === 'openai').hasKey, true);
  const moved = await saveAssistantSettings({ provider: 'openai', baseUrl: 'https://elsewhere.example/v1' });
  assert.equal(moved.providers.find(p => p.id === 'openai').hasKey, false, 'the key does not go to another address');
  await assert.rejects(saveAssistantSettings({ provider: 'custom', baseUrl: 'http://example.com/v1' }), { code: 'INVALID_ARGUMENTS' });
  await assert.rejects(saveAssistantSettings({ provider: '__proto__' }), { code: 'INVALID_ARGUMENTS' });
  if (process.platform !== 'win32') assert.equal((await fs.stat(path.join(root, 'settings', 'assistant.json'))).mode & 0o077, 0);
  assert.equal((await assistantStatus()).provider, 'openai');
});

test('Claude Code: only the editor tools, the same conversation next time', { skip: process.platform === 'win32' && 'the stand-in is a shell script' }, async () => {
  const bin = path.join(root, 'bin'), log = path.join(root, 'claude-args.jsonl');
  await fs.mkdir(bin);
  await fs.writeFile(path.join(bin, 'claude'), `#!${process.execPath}
const fs = require('node:fs'); let text = '';
process.stdin.on('data', d => { text += d; }).on('end', () => {
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), text }) + '\\n');
  for (const e of [{ type: 'system', subtype: 'init', session_id: 'S1' },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'mcp__ai-edit-studio__studio_edit', input: { summary: 'Tighter' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't' }] } },
    { type: 'assistant', message: { content: [{ type: 'text', text: 'Tighter now.' }] } },
    { type: 'result', is_error: false, session_id: 'S1' }]) console.log(JSON.stringify(e));
});`, { mode: 0o755 });
  const before = process.env.PATH; process.env.PATH = `${bin}${path.delimiter}${before}`;
  try {
    await saveAssistantSettings({ provider: 'claude-code' });
    for (const text of ['Make it tighter', 'More']) { await sendChat(ID(6), { text }, project()); await finished(ID(6)); }
    const chat = chatView(ID(6)), runs = (await fs.readFile(log, 'utf8')).trim().split('\n').map(l => JSON.parse(l));
    assert.deepEqual(roles(chat).slice(0, 3), ['user', 'tool', 'assistant']); assert.equal(chat.messages[1].text, 'Tighter'); assert.equal(chat.messages[1].status, 'done');
    const { args, text } = runs[0];
    assert.equal(text, 'Make it tighter'); assert.equal(args[args.indexOf('--tools') + 1], ''); assert.ok(args.includes('--strict-mcp-config'));
    assert.equal(runs[1].args[runs[1].args.indexOf('--resume') + 1], 'S1'); assert.ok(!args.includes('--resume'));
  } finally { process.env.PATH = before; }
});

test('inside the desktop app every agent setting starts Electron as Node', async () => {
  const app = nodeRuntime({ electron: '45.0.0' }, '/Apps/AI Edit Studio');
  assert.deepEqual(app, { command: '/Apps/AI Edit Studio', env: { ELECTRON_RUN_AS_NODE: '1' } });
  assert.deepEqual(nodeRuntime({ node: '22' }, '/usr/bin/node').env, {});
  assert.match(codexBlock({ node: 'x', launcher: 'y', env: app.env }), /^env = \{ ELECTRON_RUN_AS_NODE = "1" \}$/m);
  assert.doesNotMatch(codexBlock({ node: 'x', launcher: 'y' }), /^env/m);
  const home = await fs.mkdtemp(path.join(root, 'home-')), runs = [];
  await fs.mkdir(path.join(home, '.cursor'));
  await install({ env: { XDG_CONFIG_HOME: path.join(home, '.config') }, home, platform: 'linux', node: app.command, nodeEnv: app.env, dataRoot: path.join(home, 'data'),
    ffmpegCheck: () => ({ status: 'done', detail: '' }), which: n => (n === 'claude' ? '/bin/claude' : null), run: (_f, a) => { runs.push(a.join(' ')); return { ok: true, output: '' }; } });
  assert.deepEqual(JSON.parse(await fs.readFile(path.join(home, '.cursor', 'mcp.json'), 'utf8')).mcpServers['ai-edit-studio'].env, app.env);
  assert.ok(runs.some(r => r.startsWith('mcp add -s user ai-edit-studio -e ELECTRON_RUN_AS_NODE=1 -- /Apps/AI Edit Studio ')), runs.join('\n'));
});

test('nothing that costs money is chosen by itself', async () => {
  assert.deepEqual(Object.keys(PRESETS).slice(0, 2), ['ollama', 'lmstudio'], 'the free ones come first');
  await fs.rm(path.join(process.env.GAME_TRAILER_STUDIO_DATA_ROOT, 'settings', 'assistant.json'), { force: true });
  process.env.OPENAI_API_KEY = 'sk-from-the-environment';
  try {
    const status = await assistantStatus();
    assert.equal(status.providers.find(p => p.id === 'openai').ready, true);
    assert.ok([null, 'ollama', 'lmstudio', 'claude-code'].includes(status.provider), `chosen: ${status.provider}`);
  } finally { delete process.env.OPENAI_API_KEY; }
});
