// AI Edit Studio as an app for Windows and macOS: a window around the editor that the engine serves on this computer.
// The app adds what a browser cannot do: open files in place, menus, notifications, a project folder of your choice.
import { app, BrowserWindow, Menu, Notification, dialog, ipcMain, powerSaveBlocker, screen, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { startEngine } from './engine-process.mjs';
import { menuTemplate, translator } from './menu.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENGINE = app.isPackaged ? path.join(process.resourcesPath, 'engine') : path.join(HERE, 'engine');
const SITE = 'https://laaielichter.github.io/Ai-edit-studio/', REPO = 'https://github.com/laaielichter/Ai-edit-studio';
const PORT = Number(process.env.GAME_TRAILER_STUDIO_PORT || 32146), ORIGIN = `http://127.0.0.1:${PORT}`;
const MEDIA = ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi', 'png', 'jpg', 'jpeg', 'webp'];

// The engine keeps its own settings.json in "AI Edit Studio"; the window's data gets a folder of its own.
app.setPath('userData', process.env.AI_EDIT_STUDIO_APP_DATA || path.join(app.getPath('appData'), 'AI Edit Studio Desktop'));
if (process.platform === 'win32') app.setAppUserModelId('io.github.laaielichter.ai-edit-studio');
// Chromium would fetch parts for itself from Google; the app has no use for them.
app.commandLine.appendSwitch('disable-component-update');
if (!app.requestSingleInstanceLock()) app.exit(0);

let win = null, engine = null, t = text => text, nl = false, closing = false, quitting = false, pageReady = false, job = { busy: false, progress: 0 }, blocker = null;
const waiting = []; // commands for a page that is still loading
const say = (en, dutch) => (nl ? dutch : en);

// ---------------------------------------------------------------- settings
const readJson = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')) ?? {}; } catch { return {}; } };
const appSettings = () => readJson(path.join(app.getPath('userData'), 'app.json'));
function saveAppSettings(patch) {
  fs.mkdirSync(app.getPath('userData'), { recursive: true });
  fs.writeFileSync(path.join(app.getPath('userData'), 'app.json'), `${JSON.stringify({ ...appSettings(), ...patch }, null, 2)}\n`);
}
const { userSettingsFile, readUserSettings } = await import(pathToFileURL(path.join(ENGINE, 'src', 'settings.mjs')));
const { version: VERSION } = readJson(path.join(ENGINE, 'package.json'));

/** The project folder, shared with agents that start the engine themselves. Chosen once, on the first start. */
function ensureDataRoot() {
  if (process.env.GAME_TRAILER_STUDIO_DATA_ROOT?.trim()) return;
  if (String(readUserSettings().dataRoot ?? '').trim()) return;
  // Not Documents: on many computers that folder is copied to a cloud drive, and renders are large.
  const old = path.join(app.getPath('documents'), 'AI Edit Studio');
  setDataRoot(process.platform === 'win32' && fs.existsSync(path.join(old, 'studio')) ? old : path.join(app.getPath('videos'), 'AI Edit Studio'));
}
function setDataRoot(dataRoot) {
  const file = userSettingsFile();
  fs.mkdirSync(dataRoot, { recursive: true });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify({ ...readUserSettings(), engine: ENGINE, dataRoot, version: VERSION }, null, 2)}\n`);
}

// ---------------------------------------------------------------- engine
const logFile = () => path.join(app.getPath('userData'), 'engine.log');
async function runEngine() {
  engine = await startEngine({ engineDir: ENGINE, port: PORT, version: VERSION, logFile: logFile() });
  engine.child?.once('exit', async () => {
    if (quitting || engine?.stopping) return;
    const { response } = await dialog.showMessageBox({ type: 'error', message: say('The editing engine stopped.', 'De montagemotor is gestopt.'), detail: say('Your saved work is safe.', 'Je opgeslagen werk is veilig.'), buttons: [say('Start again', 'Opnieuw starten'), say('Quit', 'Afsluiten')] });
    if (response === 1) return app.quit();
    try { await runEngine(); win?.loadURL(ORIGIN); } catch (e) { fail(e); }
  });
}
async function stopEngine() { if (!engine) return; engine.stopping = true; await engine.stop(); engine = null; }
function fail(error) {
  if (error.code === 'OTHER_VERSION') dialog.showErrorBox('AI Edit Studio', say(`Version ${error.version} of AI Edit Studio is already running on this computer, probably started by an agent. Close that agent or restart the computer, then open the app again.`,
    `Versie ${error.version} van AI Edit Studio draait al op deze computer, waarschijnlijk gestart door een agent. Sluit die agent of herstart de computer en open de app opnieuw.`));
  else dialog.showErrorBox(say('AI Edit Studio could not start', 'AI Edit Studio kon niet starten'), `${error.message}\n\n${logFile()}`);
  app.quit();
}

// ---------------------------------------------------------------- window
const send = command => { if (win && pageReady) win.webContents.send('command', command); else waiting.push(command); };
const external = url => { if (/^https:\/\//i.test(url)) void shell.openExternal(url); };
const ours = event => event.senderFrame?.url?.startsWith(`${ORIGIN}/`) && event.sender === win?.webContents;

function savedBounds() {
  const b = appSettings().window; if (!b) return { width: 1480, height: 940 };
  const visible = screen.getAllDisplays().some(d => b.x < d.workArea.x + d.workArea.width - 80 && b.x + b.width > d.workArea.x + 80 && b.y >= d.workArea.y - 10 && b.y < d.workArea.y + d.workArea.height - 80);
  return visible ? b : { width: b.width, height: b.height };
}
function createWindow() {
  pageReady = false; closing = false;
  win = new BrowserWindow({ ...savedBounds(), minWidth: 1000, minHeight: 640, backgroundColor: '#0c0f11', title: 'AI Edit Studio', show: false, icon: path.join(HERE, 'build', 'icon.png'),
    webPreferences: { preload: path.join(HERE, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  if (appSettings().maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { external(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (event, url) => { if (!url.startsWith(`${ORIGIN}/`)) { event.preventDefault(); external(url); } });
  win.webContents.on('did-start-navigation', details => { if (details.isMainFrame && !details.isSameDocument) pageReady = false; });
  win.webContents.on('will-prevent-unload', event => {
    const choice = dialog.showMessageBoxSync(win, { type: 'question', message: say('Save your changes first?', 'Eerst je wijzigingen opslaan?'), buttons: [say('Save', 'Opslaan'), say('Don’t save', 'Niet opslaan'), say('Cancel', 'Annuleren')], defaultId: 0, cancelId: 2 });
    if (choice === 1) event.preventDefault(); // Electron: this lets the page go
    else if (choice === 0) send({ name: closing ? 'save-and-close' : 'save' });
    if (choice !== 1) { closing = false; if (choice === 2) quitting = false; }
  });
  win.on('close', event => {
    closing = true;
    const { width, height, x, y } = win.getNormalBounds();
    saveAppSettings({ window: { width, height, x, y }, maximized: win.isMaximized() });
    if (!job.busy || !engine?.owned) return;
    const choice = dialog.showMessageBoxSync(win, { type: 'question', message: say('A render is still running.', 'Er loopt nog een render.'), detail: say('If you stop now, you can resume it later.', 'Als je nu stopt, kun je hem later hervatten.'), buttons: [say('Keep rendering', 'Doorgaan met renderen'), say('Stop and close', 'Stoppen en sluiten')], defaultId: 0, cancelId: 0 });
    if (choice === 0) { event.preventDefault(); closing = false; quitting = false; }
  });
  win.on('closed', () => { win = null; setJob({ busy: false, progress: 0 }); if (quitting) app.quit(); });
  void win.loadURL(ORIGIN);
}
function setJob(next) {
  job = next;
  win?.setProgressBar(job.busy ? (job.progress > 0 ? Math.min(1, job.progress) : 2) : -1);
  if (job.busy && blocker === null) blocker = powerSaveBlocker.start('prevent-app-suspension');
  if (!job.busy && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
}

// ---------------------------------------------------------------- questions from the page
/** Only files the engine made (or the person's own sources in the project folder) can be shown or copied. */
function checkedOutput(file) {
  const root = fs.realpathSync(engine.health.dataRoot), real = fs.realpathSync(path.resolve(file)), rel = path.relative(root, real);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Not a file of this project folder.');
  return real;
}
ipcMain.on('ready', event => { if (!ours(event)) return; pageReady = true; for (const c of waiting.splice(0)) send(c); });
ipcMain.on('job', (event, state) => { if (ours(event)) setJob(state); });
ipcMain.on('notify', (event, note) => {
  if (!ours(event) || win.isFocused() || !Notification.isSupported()) return;
  const n = new Notification({ title: note.title.slice(0, 120), body: note.body.slice(0, 300) });
  n.on('click', () => { win?.show(); win?.focus(); });
  n.show();
});
ipcMain.handle('show-in-folder', (event, file) => { if (ours(event)) shell.showItemInFolder(checkedOutput(file)); });
ipcMain.handle('save-copy', async (event, file) => {
  if (!ours(event)) return null;
  const from = checkedOutput(file);
  const { filePath } = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('videos'), path.basename(from)) });
  if (!filePath) return null;
  await fs.promises.copyFile(from, filePath);
  return filePath;
});
let question = null;
ipcMain.on('prompt', (event, q) => {
  if (!ours(event) || question) { event.returnValue = null; return; }
  const box = new BrowserWindow({ parent: win, modal: true, width: 460, height: 210, useContentSize: true, resizable: false, minimizable: false, maximizable: false, backgroundColor: '#11171a', autoHideMenuBar: true,
    webPreferences: { preload: path.join(HERE, 'prompt-preload.cjs'), contextIsolation: true, sandbox: true } });
  question = { box, message: q.message.slice(0, 300), value: q.value.slice(0, 200), answer: null };
  box.on('closed', () => { const { answer } = question; question = null; event.returnValue = answer; });
  void box.loadFile(path.join(HERE, 'prompt.html'));
});
ipcMain.handle('prompt-question', event => (event.sender === question?.box.webContents ? { message: question.message, value: question.value, cancel: say('Cancel', 'Annuleren') } : null));
ipcMain.on('prompt-answer', (event, answer) => { if (event.sender === question?.box.webContents) { question.answer = answer; question.box.close(); } });

// ---------------------------------------------------------------- menu actions
const footageIn = args => args.filter(a => !a.startsWith('-') && MEDIA.includes(path.extname(a).slice(1).toLowerCase()) && fs.existsSync(a)).map(a => path.resolve(a));
function openFiles(files) {
  if (!files.length) return;
  if (!win && engine) createWindow();
  send({ name: 'footage', files });
  win?.show(); win?.focus();
}
const actions = {
  openFootage: async () => { const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Video', extensions: MEDIA }] }); openFiles(filePaths); },
  showFolder: () => void shell.openPath(engine.health.dataRoot),
  moveFolder: async () => {
    if (process.env.GAME_TRAILER_STUDIO_DATA_ROOT) return;
    const { response } = await dialog.showMessageBox(win, { message: say('Choose another project folder', 'Andere projectmap kiezen'), detail: say(`Projects and renders are now in:\n${engine.health.dataRoot}\n\nProjects you already made stay there. Choose the old folder again to see them.`, `Projecten en renders staan nu in:\n${engine.health.dataRoot}\n\nProjecten die je al hebt gemaakt blijven daar staan. Kies de oude map opnieuw om ze te zien.`), buttons: [say('Choose a folder…', 'Map kiezen…'), say('Cancel', 'Annuleren')], cancelId: 1 });
    if (response === 1) return;
    const { filePaths: [folder] } = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: engine.health.dataRoot });
    if (!folder) return;
    if (job.busy || !engine.owned) { dialog.showErrorBox('AI Edit Studio', say('Wait until the engine is free: a render or an agent is using it.', 'Wacht tot de motor vrij is: een render of een agent gebruikt hem.')); return; }
    try { await stopEngine(); setDataRoot(folder); await runEngine(); await win.loadURL(ORIGIN); } catch (e) { fail(e); }
  },
  website: () => external(SITE), report: () => external(`${REPO}/issues/new/choose`), showLog: () => shell.showItemInFolder(logFile()),
  checkUpdates: () => void checkUpdates(true),
  autoUpdate: () => appSettings().autoUpdate !== false, setAutoUpdate: on => saveAppSettings({ autoUpdate: on }),
};

// ---------------------------------------------------------------- updates
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return x[i] > y[i]; return false; };
/** Windows installs updates itself. macOS only does that for apps with a paid Apple certificate, so there we point to the download. */
async function checkUpdates(asked) {
  const upToDate = () => asked && dialog.showMessageBox(win, { message: say('You have the newest version.', 'Je hebt de nieuwste versie.'), detail: VERSION });
  try {
    if (process.platform === 'win32' && app.isPackaged) {
      const { default: { autoUpdater } } = await import('electron-updater');
      autoUpdater.logger = null;
      const found = await autoUpdater.checkForUpdates();
      if (!found?.isUpdateAvailable) return void upToDate();
      await found.downloadPromise;
      const { response } = await dialog.showMessageBox(win, { message: say(`Version ${found.updateInfo.version} is ready.`, `Versie ${found.updateInfo.version} staat klaar.`), detail: say('It is installed when you close the app, or now.', 'Hij wordt geïnstalleerd als je de app sluit, of nu.'), buttons: [say('Restart now', 'Nu herstarten'), say('Later', 'Later')], cancelId: 1 });
      if (response === 0 && !job.busy) autoUpdater.quitAndInstall();
      return;
    }
    const r = await fetch('https://api.github.com/repos/laaielichter/Ai-edit-studio/releases/latest', { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(10_000) });
    const latest = String((await r.json()).tag_name ?? '').replace(/^v/, '');
    if (!/^\d+\.\d+\.\d+$/.test(latest) || !newer(latest, VERSION)) return void upToDate();
    const { response } = await dialog.showMessageBox(win, { message: say(`Version ${latest} is out.`, `Versie ${latest} is uit.`), buttons: [say('Download', 'Downloaden'), say('Later', 'Later')], cancelId: 1 });
    if (response === 0) external(`${SITE}#download`);
  } catch (e) { if (asked) dialog.showErrorBox('AI Edit Studio', say(`Could not look for updates: ${e.message}`, `Zoeken naar updates lukte niet: ${e.message}`)); }
}

// ---------------------------------------------------------------- life of the app
app.on('second-instance', (_event, args) => { if (win?.isMinimized()) win.restore(); win?.focus(); openFiles(footageIn(args.slice(1))); });
app.on('open-file', (event, file) => { event.preventDefault(); openFiles(footageIn([file])); });
app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => { if (process.platform !== 'darwin' || quitting) app.quit(); });
app.on('activate', () => { if (!win && engine) createWindow(); });
app.on('will-quit', event => { if (!engine) return; event.preventDefault(); void stopEngine().finally(() => app.exit(0)); });

// Not a top-level await: Electron only becomes ready after this file has run to its end.
void app.whenReady().then(async () => {
  nl = (app.getPreferredSystemLanguages()[0] ?? app.getLocale()).toLowerCase().startsWith('nl');
  t = translator(nl ? 'nl' : 'en');
  if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerLanguages([]); // or it fetches a dictionary from Google
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setPermissionRequestHandler((contents, permission, allow) => allow(contents === win?.webContents && ['fullscreen', 'clipboard-sanitized-write'].includes(permission)));
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate({ t, mac: process.platform === 'darwin', send, actions })));
  // Opened from the disk image or Downloads, macOS runs a hidden copy whose place changes; agents could not find it again.
  if (process.platform === 'darwin' && app.isPackaged && !process.env.AI_EDIT_STUDIO_APP_DATA && !app.isInApplicationsFolder()) {
    const { response } = await dialog.showMessageBox({ message: say('Move AI Edit Studio to Applications?', 'AI Edit Studio naar Programma’s verplaatsen?'), detail: say('Agents and updates need it in a fixed place.', 'Agents en updates hebben hem op een vaste plek nodig.'), buttons: [say('Move', 'Verplaatsen'), say('Not now', 'Niet nu')], cancelId: 1 });
    try { if (response === 0 && app.moveToApplicationsFolder()) return; } catch (e) { dialog.showErrorBox('AI Edit Studio', e.message); }
  }
  try {
    ensureDataRoot();
    await runEngine();
    createWindow();
    openFiles(footageIn(process.argv.slice(1)));
    if (actions.autoUpdate() && app.isPackaged && !process.env.AI_EDIT_STUDIO_NO_UPDATE) setTimeout(() => void checkUpdates(false), 15_000);
  } catch (e) { fail(e); }
});
