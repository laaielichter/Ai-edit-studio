// The Agent tab: a chat with the assistant next to the timeline. It edits with the same tools as every other agent;
// this file only shows the conversation, lets the person choose who helps, and offers one click to undo a turn.
import { t } from './i18n.js';

const $ = id => document.getElementById(id);
const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text !== undefined) node.textContent = text; return node; };
const button = (text, cls, onclick) => { const b = el('button', cls, text); b.type = 'button'; b.onclick = onclick; return b; };
let ctx;
const A = { chat: null, chatFor: null, status: null, loading: 0, draftProvider: null };
const IDEAS = ['Make a 30 second vertical short with captions', 'Take out the silences and slips', 'Put the strongest moment first', 'Put the cuts on the beat', 'Give it a warm film look'];
const HELP = {
  'claude-code': 'Uses the Claude Code on this computer and your own account.',
  anthropic: 'Uses your own API key from platform.claude.com. You pay Anthropic per use.',
  ollama: 'Free and on this computer. Install Ollama from ollama.com, get a model that can use tools, and set its context to at least 32,000 tokens.',
  lmstudio: 'Free and on this computer. Install LM Studio from lmstudio.ai and start its server with a model that can use tools and a context of at least 32,000 tokens.',
  openai: 'Uses your own API key. You pay the provider per use.', openrouter: 'Uses your own API key. You pay the provider per use.',
  custom: 'Any server that speaks the OpenAI chat format.',
};
const chosen = () => A.status?.providers.find(p => p.id === A.status.provider) ?? null;
const url = action => `/api/assistant/chats/${ctx.state.project.id}${action ? `/${action}` : ''}`;

async function loadStatus() { try { A.status = (await ctx.api('/api/assistant')).assistant; } catch { A.status = null; } renderSetup(); renderAssistant(); }
async function loadChat() {
  const id = ctx.state.project?.id; if (!id) return;
  const mine = ++A.loading;
  try { const { chat } = await ctx.api(url()); if (mine === A.loading && ctx.state.project?.id === id) { A.chat = chat; A.chatFor = id; renderAssistant(); } } catch { /* the project was just closed */ }
}

async function send(text) {
  const words = text.trim(); if (!words || !ctx.state.project) return;
  if (!chosen()?.ready) { $('assistant-setup').open = true; ctx.toast(t('Choose who helps you first.')); return; }
  if (!(await ctx.save({ quiet: true }))) return; // the assistant reads the saved edit
  try { A.chat = (await ctx.api(url(), 'POST', { text: words })).chat; A.chatFor = ctx.state.project.id; $('assistant-text').value = ''; }
  catch (e) { ctx.toast(e.message); }
  renderAssistant();
}
async function undoTurn(change) {
  if (!(await ctx.save({ quiet: true }))) return;
  try {
    const { project } = await ctx.api(ctx.endpoint('restore'), 'POST', { revision: ctx.state.project.revision, toRevision: change.from, author: 'editor' });
    ctx.acceptProject(project); ctx.state.dirty = false; ctx.history.reset(ctx.snapshot()); ctx.fillOptions(); ctx.renderAll();
    ctx.toast(t('Back to how it was before this answer.'));
  } catch (e) { if (e.code === 'REVISION_CONFLICT') ctx.conflict(); else ctx.toast(e.message); }
}

function line(m, last) {
  if (m.role === 'tool') {
    const row = el('li', `chat-tool ${m.status}`);
    row.append(el('span', 'tick', m.status === 'running' ? '…' : m.status === 'failed' ? '!' : '✓'), el('span', '', m.text || t(m.title)));
    return row;
  }
  if (m.role === 'changes') {
    const row = el('li', 'chat-changes');
    row.append(el('span', '', t('The edit changed (rev {a} → {b}).', { a: m.from, b: m.to })));
    if (last) row.append(button(t('Undo this'), 'ghost', () => undoTurn(m)));
    return row;
  }
  const row = el('li', `chat-${m.role}`);
  row.textContent = m.role === 'error' ? (m.stopped ? t('Stopped.') : m.text) : m.text;
  return row;
}
export function renderAssistant() {
  if (!ctx?.state.project || !$('assistant-log')) return;
  if (A.chatFor !== ctx.state.project.id) { A.chat = null; A.chatFor = ctx.state.project.id; void loadChat(); }
  const messages = A.chat?.messages ?? [], running = Boolean(A.chat?.running), log = $('assistant-log'), p = chosen();
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 60, lastChange = messages.findLast(m => m.role === 'changes');
  log.replaceChildren(...messages.map(m => line(m, m === lastChange && !running)));
  if (running && messages.at(-1)?.status !== 'running') log.append(el('li', 'chat-wait', t('Thinking…')));
  if (atEnd || running) log.scrollTop = log.scrollHeight;
  log.hidden = !messages.length;
  $('assistant-ideas').hidden = messages.length > 0;
  $('assistant-send').hidden = running; $('assistant-stop').hidden = !running;
  $('assistant-clear').hidden = !messages.length || running;
  $('assistant-who').textContent = p?.ready ? (p.model ? `${t(p.name)} · ${p.model}` : t(p.name)) : t('Nobody chosen yet');
  $('assistant-privacy').textContent = !p?.ready ? '' : p.local ? t('Everything stays on this computer.') : t('Your words, measurements and the still frames it looks at go to {name}. Your video files do not.', { name: t(p.name) });
}

function renderSetup() {
  const s = A.status; if (!s) return;
  const id = A.draftProvider ?? s.provider ?? 'ollama', p = s.providers.find(x => x.id === id), select = $('assistant-provider');
  select.replaceChildren(...s.providers.map(x => { const o = el('option', '', `${t(x.name)}${x.ready ? ' ✓' : ''}`); o.value = x.id; o.selected = x.id === id; return o; }));
  $('assistant-help').textContent = t(HELP[id]) + (id === 'claude-code' && !p.ready ? ` ${t('It was not found here. Install it from claude.com/claude-code, or choose another.')}` : '');
  const server = id !== 'claude-code' && id !== 'anthropic';
  $('assistant-url-row').hidden = !server; $('assistant-url').value = p.baseUrl ?? '';
  $('assistant-key-row').hidden = !(p.needsKey || id === 'custom'); $('assistant-key').value = '';
  $('assistant-key').placeholder = p.hasKey ? t('Saved on this computer') : t('Paste your key');
  $('assistant-model').value = p.model ?? ''; $('assistant-model').placeholder = id === 'claude-code' ? t('Its own choice') : '';
  $('assistant-models').replaceChildren(...p.models.map(m => { const o = el('option'); o.value = m; return o; }));
  if (!chosen()?.ready) $('assistant-setup').open = true;
}
async function saveSetup() {
  const provider = $('assistant-provider').value, key = $('assistant-key').value.trim();
  const body = { provider, model: $('assistant-model').value, ...($('assistant-url-row').hidden ? {} : { baseUrl: $('assistant-url').value }), ...(key ? { apiKey: key } : {}) };
  try {
    A.status = (await ctx.api('/api/assistant', 'POST', body)).assistant; A.draftProvider = null; renderSetup(); renderAssistant();
    if (chosen()?.ready) { $('assistant-setup').open = false; $('assistant-text').focus(); } else ctx.toast(t('{name} does not answer yet. Check the steps above.', { name: t(chosen()?.name ?? '') }));
  } catch (e) { ctx.toast(e.message); }
}
async function connectApps(e) {
  e.target.disabled = true;
  try {
    const { steps } = await ctx.api('/api/agent-connect', 'POST', {}), found = steps.filter(s => s.status !== 'skipped');
    for (const list of document.querySelectorAll('.connect-result')) list.replaceChildren(...(found.length ? found.map(s => el('li', s.status === 'failed' ? 'bad' : '', `${s.status === 'failed' ? '✖' : '✓'} ${s.step}${s.status === 'failed' ? `: ${s.detail}` : ` · ${t('restart it to see the tools')}`}`)) : [el('li', '', t('No agent apps found on this computer. Copy the settings below into yours.'))]));
  } catch (err) { ctx.toast(err.message); } finally { e.target.disabled = false; }
}
export function onTabAssistant(tab) { if (tab === 'agent') { void loadStatus(); void loadChat(); } }
function open() {
  if (!ctx.state.project) { ctx.toast(t('Open a project first, then tell the assistant what you want.')); return; }
  ctx.switchTab('right', 'agent'); $('assistant-text').focus();
}

export function initAssistant(context) {
  ctx = context;
  $('assistant-ideas').replaceChildren(...IDEAS.map(idea => button(t(idea), 'ghost', () => { $('assistant-text').value = t(idea); $('assistant-text').focus(); })));
  $('assistant-send').onclick = () => send($('assistant-text').value);
  $('assistant-text').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!A.chat?.running) send($('assistant-text').value); } };
  $('assistant-stop').onclick = async () => { try { A.chat = (await ctx.api(url('stop'), 'POST', {})).chat; renderAssistant(); } catch (e) { ctx.toast(e.message); } };
  $('assistant-clear').onclick = async () => { try { A.chat = (await ctx.api(url('clear'), 'POST', {})).chat; renderAssistant(); } catch (e) { ctx.toast(e.message); } };
  $('assistant-provider').onchange = () => { A.draftProvider = $('assistant-provider').value; renderSetup(); };
  $('assistant-save').onclick = saveSetup; $('assistant-open').onclick = open;
  for (const b of document.querySelectorAll('.connect-apps')) b.onclick = connectApps;
  document.addEventListener('studio:assistant', open);
  if (!('EventSource' in window)) return;
  let soon = null;
  new EventSource('/api/events').addEventListener('assistant', e => {
    try { if (JSON.parse(e.data).id !== ctx.state.project?.id) return; } catch { return; }
    clearTimeout(soon); soon = setTimeout(() => { void loadChat(); ctx.pollSoon(); }, 120);
  });
}
