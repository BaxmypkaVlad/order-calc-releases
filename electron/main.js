/* Главный процесс Windows-приложения «Калькулятор заказа».
   Хранит данные в файле (атомарная запись + автокопии), ведёт журнал ошибок, обновляется из GitHub Releases. */
'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

const APP_TITLE = 'Калькулятор заказа';
const KEEP_BACKUPS = 30;
const UPDATE_EVERY_MS = 4 * 60 * 60 * 1000;

// ---------- одна копия программы ----------
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

// ---------- пути ----------
const dataDir = () => app.getPath('userData');
const P = {
  data: () => path.join(dataDir(), 'data.json'),
  prev: () => path.join(dataDir(), 'data.prev.json'),
  errors: () => path.join(dataDir(), 'errors.json'),
  window: () => path.join(dataDir(), 'window.json'),
  backups: () => path.join(dataDir(), 'backups'),
};

// ---------- запись файлов без риска потерять данные ----------
function writeAtomic(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, text, null, 'utf8'); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  fs.renameSync(tmp, file);
}
const readText = file => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { return null; } };
const isJson = t => { try { JSON.parse(t); return true; } catch (e) { return false; } };

// ---------- журнал ошибок ----------
function logError(message, stack, source) {
  try {
    let list = [];
    const t = readText(P.errors());
    if (t && isJson(t)) list = JSON.parse(t);
    list.push({ at: new Date().toISOString(), message: String(message).slice(0, 1000), stack: String(stack || '').slice(0, 4000), source: source || 'main' });
    writeAtomic(P.errors(), JSON.stringify(list.slice(-300)));
    if (win && !win.isDestroyed()) win.webContents.send('errors:changed');
  } catch (e) { console.error(e); }
}
process.on('uncaughtException', e => logError(e.message, e.stack, 'main'));
process.on('unhandledRejection', r => logError(r && r.message ? r.message : String(r), r && r.stack, 'main'));

// ---------- данные ----------
function loadData() {
  const t = readText(P.data());
  if (t == null || t === '') return '';
  if (isJson(t)) return t;
  // файл повреждён (например, выключили свет во время записи) — берём предыдущую версию
  logError('Файл данных повреждён, загружена предыдущая версия', '', 'storage');
  fs.copyFileSync(P.data(), path.join(dataDir(), `data.broken-${Date.now()}.json`));
  const prev = readText(P.prev());
  return prev && isJson(prev) ? prev : '';
}
let lastSaved = null;
function saveData(json) {
  if (!isJson(json)) throw new Error('попытка записать неверные данные');
  if (json === lastSaved) return;
  const cur = readText(P.data());
  if (cur && isJson(cur)) writeAtomic(P.prev(), cur);
  writeAtomic(P.data(), json);
  lastSaved = json;
}
const stamp = () => new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
function backupNow(tag) {
  const t = readText(P.data());
  if (!t || !isJson(t)) return null;
  fs.mkdirSync(P.backups(), { recursive: true });
  const name = `data_${stamp()}${tag ? '_' + tag : ''}.json`;
  writeAtomic(path.join(P.backups(), name), t);
  const all = fs.readdirSync(P.backups()).filter(f => /^data_.*\.json$/.test(f)).sort();
  for (const f of all.slice(0, Math.max(0, all.length - KEEP_BACKUPS))) fs.unlinkSync(path.join(P.backups(), f));
  return name;
}
function listBackups() {
  try {
    return fs.readdirSync(P.backups()).filter(f => /^data_.*\.json$/.test(f)).sort().reverse().map(name => {
      const m = name.match(/^data_(\d{4})-(\d\d)-(\d\d)-(\d\d)-(\d\d)-(\d\d)(?:_(.*))?\.json$/);
      const label = m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]} (UTC)${m[7] === 'before-restore' ? ' — перед восстановлением' : ''}` : name;
      return { name, label, size: fs.statSync(path.join(P.backups(), name)).size };
    });
  } catch (e) { return []; }
}

// ---------- IPC (синхронные — чтобы данные гарантированно записались до следующего действия) ----------
const syncHandler = (ch, fn) => ipcMain.on(ch, (e, ...a) => {
  try { e.returnValue = fn(...a); } catch (err) { logError(err.message, err.stack, ch); e.returnValue = ch === 'data:save' ? err.message : null; }
});
syncHandler('app:info', () => ({ version: app.getVersion(), dataDir: dataDir() }));
syncHandler('data:load', loadData);
syncHandler('data:save', json => { saveData(json); return true; });
syncHandler('data:size', () => { try { return fs.statSync(P.data()).size; } catch (e) { return 0; } });
syncHandler('errors:read', () => readText(P.errors()) || '[]');
syncHandler('errors:write', json => { if (isJson(json)) writeAtomic(P.errors(), json); return true; });
syncHandler('backup:list', listBackups);
syncHandler('backup:read', name => { if (!/^data_[\w-]+\.json$/.test(name)) throw new Error('bad name'); return readText(path.join(P.backups(), name)); });
syncHandler('backup:now', tag => backupNow(String(tag || '').replace(/[^\w-]/g, '')));
ipcMain.on('shell:openDataDir', () => shell.openPath(dataDir()));
ipcMain.on('shell:openExternal', (e, url) => { if (/^https:\/\//.test(url)) shell.openExternal(url); });
ipcMain.on('renderer:error', (e, m, s) => logError(m, s, 'renderer'));

// ---------- обновления ----------
let updater = null;
let manualCheck = false;
function sendUpdate(state, extra) {
  const msg = Object.assign({ state, at: Date.now(), manual: manualCheck }, extra || {});
  if (state !== 'checking' && state !== 'available' && state !== 'progress') manualCheck = false;
  if (win && !win.isDestroyed()) win.webContents.send('update', msg);
}
function setupUpdater() {
  if (!app.isPackaged) return;
  try { updater = require('electron-updater').autoUpdater; } catch (e) { logError('electron-updater не загрузился: ' + e.message, e.stack, 'update'); return; }
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('checking-for-update', () => sendUpdate('checking'));
  updater.on('update-not-available', () => sendUpdate('none'));
  updater.on('update-available', i => sendUpdate('available', { version: i.version }));
  updater.on('download-progress', p => sendUpdate('progress', { percent: p.percent }));
  updater.on('update-downloaded', i => sendUpdate('ready', { version: i.version }));
  updater.on('error', e => {
    // нет интернета — не ошибка программы, в журнал пишем только при ручной проверке
    if (manualCheck) logError('Проверка обновлений: ' + (e && e.message), e && e.stack, 'update');
    sendUpdate('error', { message: e && e.message });
  });
  const check = () => updater.checkForUpdates().catch(() => {});
  setTimeout(check, 5000);
  setInterval(check, UPDATE_EVERY_MS);
}
ipcMain.on('update:check', () => {
  if (!updater) { sendUpdate('dev'); return; }
  manualCheck = true;
  updater.checkForUpdates().catch(() => {});
});
ipcMain.on('update:install', () => {
  if (!updater) return;
  // isSilent=true: без окна установщика с полосой; isForceRunAfter=true: программа сразу запускается снова
  setImmediate(() => updater.quitAndInstall(true, true));
});

// ---------- окно ----------
let win = null;
function loadBounds() {
  const t = readText(P.window());
  return t && isJson(t) ? JSON.parse(t) : { width: 1360, height: 860 };
}
function createWindow() {
  const b = loadBounds();
  win = new BrowserWindow({
    width: b.width, height: b.height, x: b.x, y: b.y, minWidth: 980, minHeight: 600,
    title: APP_TITLE, backgroundColor: '#f3f3f3', show: false, autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.setMenu(null);
  if (b.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, '..', 'index.html'));

  // внешние ссылки (Telegram и т.п.) — в браузере, а не внутри программы
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); if (/^https:\/\//.test(url)) shell.openExternal(url); } });

  // если страница упала — записать и перезагрузить (данные уже на диске)
  win.webContents.on('render-process-gone', (e, d) => {
    logError(`Окно программы аварийно закрылось (${d.reason})`, '', 'renderer');
    if (d.reason !== 'clean-exit' && !win.isDestroyed()) setTimeout(() => win.reload(), 500);
  });
  win.on('unresponsive', () => logError('Окно программы не отвечает', '', 'renderer'));

  const saveBounds = () => {
    try { writeAtomic(P.window(), JSON.stringify(Object.assign({}, win.getNormalBounds(), { maximized: win.isMaximized() }))); } catch (e) { /* не критично */ }
  };
  win.on('close', saveBounds);
  win.on('closed', () => { win = null; });
}

app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  try { backupNow(); } catch (e) { logError('Не удалось сделать автокопию: ' + e.message, e.stack, 'backup'); }
  createWindow();
  setupUpdater();
}).catch(e => { logError(e.message, e.stack, 'startup'); dialog.showErrorBox(APP_TITLE, 'Не удалось запустить программу: ' + e.message); });
app.on('window-all-closed', () => app.quit());
