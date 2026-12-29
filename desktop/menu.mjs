// The menu bar, in the language of the computer (English or Dutch). Items send a command to the page, which presses
// its own button; the shortcuts are the editor's own.
const NL = {
  File: 'Bestand', Edit: 'Bewerken', View: 'Weergave', Window: 'Venster', Help: 'Help', 'New project…': 'Nieuw project…',
  'Open footage…': 'Beelden openen…', 'Open a timeline (Premiere, Resolve, Final Cut)…': 'Tijdlijn openen (Premiere, Resolve, Final Cut)…',
  Save: 'Opslaan', 'Render a preview': 'Preview renderen', 'Export…': 'Exporteren…', 'Show the project folder': 'Projectmap tonen',
  'Choose another project folder…': 'Andere projectmap kiezen…', Undo: 'Ongedaan maken', Redo: 'Opnieuw', 'Edit with the assistant': 'Bewerken met de assistent',
  'Auto-edit…': 'Automatisch monteren…', 'Keyboard shortcuts': 'Sneltoetsen', 'Check for updates…': 'Zoeken naar updates…',
  Website: 'Website', 'Report a problem': 'Probleem melden', 'Show the log': 'Logboek tonen', 'Check for updates by itself': 'Zelf naar updates zoeken', Home: 'Startscherm',
};
export const translator = locale => (locale.toLowerCase().startsWith('nl') ? text => NL[text] ?? text : text => text);

export function menuTemplate({ t, mac, send, actions }) {
  const command = (label, name, accelerator) => ({ label: t(label), accelerator, click: () => send({ name }) });
  const line = { type: 'separator' };
  return [
    ...(mac ? [{ role: 'appMenu' }] : []),
    { label: t('File'), submenu: [
      command('New project…', 'new', 'CmdOrCtrl+N'),
      { label: t('Open footage…'), accelerator: 'CmdOrCtrl+O', click: actions.openFootage },
      command('Open a timeline (Premiere, Resolve, Final Cut)…', 'timeline'), line,
      command('Save', 'save', 'CmdOrCtrl+S'), command('Render a preview', 'preview', 'CmdOrCtrl+Enter'), command('Export…', 'export', 'CmdOrCtrl+E'), line,
      { label: t('Show the project folder'), click: actions.showFolder }, { label: t('Choose another project folder…'), click: actions.moveFolder }, line,
      { role: mac ? 'close' : 'quit' }] },
    { label: t('Edit'), submenu: [
      command('Undo', 'undo', 'CmdOrCtrl+Z'), command('Redo', 'redo', 'CmdOrCtrl+Shift+Z'), line,
      { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }, line,
      command('Auto-edit…', 'auto'), command('Edit with the assistant', 'assistant', 'CmdOrCtrl+K')] },
    { label: t('View'), submenu: [command('Home', 'home'), line, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { role: 'togglefullscreen' }, line, { role: 'reload' }, { role: 'toggleDevTools' }] },
    { label: t('Window'), role: 'windowMenu' },
    { label: t('Help'), role: 'help', submenu: [
      command('Keyboard shortcuts', 'shortcuts'), { label: t('Website'), click: actions.website },
      { label: t('Report a problem'), click: actions.report }, { label: t('Show the log'), click: actions.showLog }, line,
      { label: t('Check for updates…'), click: actions.checkUpdates },
      { label: t('Check for updates by itself'), type: 'checkbox', checked: actions.autoUpdate(), click: item => actions.setAutoUpdate(item.checked) }] },
  ];
}
