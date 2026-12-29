// What the Windows and Mac app adds to the editor. In a browser window.studioDesktop does not exist and this file
// does nothing: the page is the same, the app only fills in what a browser is not allowed to do.
import { t } from './i18n.js';

const app = window.studioDesktop, $ = id => document.getElementById(id);
const button = (text, onclick) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'ghost'; b.textContent = text; b.onclick = onclick; return b; };

/** Buttons on a finished render: find the file, or put a copy where you want it. */
export function desktopFileButtons(file, toast) {
  return [
    button(t('Save a copy…'), async () => { try { const to = await app.saveCopy(file); if (to) toast(t('Saved: {file}', { file: to })); } catch (e) { toast(e.message); } }),
    button(t('Show in folder'), () => app.showInFolder(file).catch(e => toast(e.message))),
  ];
}

const usable = id => { const b = $(id); return b && !b.disabled && b.offsetParent !== null ? b : null; };
const press = id => { const b = usable(id); b?.click(); return Boolean(b); };
const inText = () => document.activeElement?.closest?.('input:not([type=range]):not([type=checkbox]),textarea,[contenteditable]');
const commands = {
  new: () => press('welcome-new') || $('new-project').click(), timeline: () => $('welcome-timeline').click(),
  save: () => press('save'), preview: () => press('preview'), export: () => press('export'), auto: () => press('auto-edit-open'),
  undo: () => (inText() ? document.execCommand('undo') : press('undo')), redo: () => (inText() ? document.execCommand('redo') : press('redo')),
  shortcuts: () => { if (!document.querySelector('dialog[open]')) $('shortcuts-button').click(); },
  home: () => { location.href = '/'; }, assistant: () => document.dispatchEvent(new CustomEvent('studio:assistant')),
  footage: c => document.dispatchEvent(new CustomEvent('studio:footage', { detail: c.files })),
  'save-and-close': () => {
    press('save');
    const started = Date.now(), wait = setInterval(() => {
      if ($('dirty').hidden) { clearInterval(wait); window.close(); } else if (Date.now() - started > 15000) clearInterval(wait);
    }, 150);
  },
};

const ACTIVE = new Set(['analyzing', 'rendering', 'previewing']);
function watchJobs() {
  const running = new Map();
  new EventSource('/api/events').addEventListener('project', e => {
    let p; try { p = JSON.parse(e.data); } catch { return; }
    const before = running.get(p.id);
    if (ACTIVE.has(p.status)) running.set(p.id, p); else running.delete(p.id);
    const now = [...running.values()].at(-1);
    app.job({ busy: Boolean(now), progress: now ? (now.progress > 1 ? now.progress / 100 : now.progress) : 0 });
    if (!before || running.has(p.id) || p.status === 'stopped') return; // stopped: the person did that
    const failed = ['failed', 'interrupted'].includes(p.status);
    app.notify({ title: failed ? t('This needs your attention') : before.status === 'analyzing' ? t('Your edit is ready') : t('Your video is ready'), body: p.message || '' });
  });
}

if (app) {
  document.documentElement.classList.add('desktop');
  window.prompt = (message, value) => app.prompt(message, value);
  for (const link of document.querySelectorAll('a[href="launch.html"]')) link.remove();
  watchJobs();
  // studio.js says when it is ready; a command before that would press a button that does nothing yet.
  document.addEventListener('studio:ready', () => app.onCommand(c => commands[c.name]?.(c)), { once: true });
}
