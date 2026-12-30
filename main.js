const { app, BrowserWindow, Tray, Menu, ipcMain, screen, nativeImage, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const { autoUpdater } = require('electron-updater');

// In development, RISAGANA_DATA_DIR points the app at another data folder, so
// visual checks and experiments never touch the real progress. It has to be
// set before the single-instance lock, which lives in that folder.
if (!app.isPackaged && process.env.RISAGANA_DATA_DIR) {
  fs.mkdirSync(process.env.RISAGANA_DATA_DIR, { recursive: true });
  app.setPath('userData', process.env.RISAGANA_DATA_DIR);
}

// Prevent multiple instances
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

const GROUPS = require('./src/hiragana');
const { buildPool, summarizeStats, dedicationRound, groupList } = require('./src/store');
const VALID_ROMAJI = new Set(Object.keys(buildPool(Object.keys(GROUPS))));
const VALID_INTERVALS = new Set([2, 5, 10, 20]);
const VALID_GROUP_KEYS = new Set(Object.keys(GROUPS));

let tray = null;
let popupWin = null;
let popupRound = null;   // what the open popup is showing: 'practice' or 'dedication'
let settingsWin = null;
let Store, Scheduler;

app.whenReady().then(() => {
  ({ Store } = require('./src/store'));
  Scheduler = require('./src/scheduler');

  try {
    app.store = new Store(path.join(app.getPath('userData'), 'hiragana-data.json'));
  } catch (err) {
    // Better to stop here than to run without a tray icon or with empty progress.
    dialog.showErrorBox(
      'Risagana Trainer',
      `Your saved progress could not be read, so nothing was changed.\n\n${err.message}`
    );
    app.quit();
    return;
  }
  app.scheduler = new Scheduler();
  // The tray menu cannot be clicked from a script, so tools/shots.js opens the
  // windows through here.
  app.windows = { showPopup, openSettings, showDedication: () => choosePopup('dedication') };

  setupTray();
  app.scheduler.start(app.store.getSettings().interval, showPopup);
  if (app.isPackaged) setupAutoUpdater();
});

// Keep app alive when all windows close
app.on('window-all-closed', () => {});

function setupTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'src', 'icon.png'));
  tray = new Tray(icon);
  tray.setToolTip('Risagana Trainer');
  rebuildMenu();
}

function rebuildMenu() {
  const menu = Menu.buildFromTemplate([
    { label: 'Risagana Trainer', enabled: false },
    { type: 'separator' },
    { label: 'Practice Now', click: () => choosePopup('practice') },
    { label: 'Settings', click: () => openSettings() },
    { type: 'separator' },
    // "To Risa-sensei": the round the app is dedicated with.
    { label: 'りさ先生へ', click: () => choosePopup('dedication') },
    { type: 'separator' },
    { label: 'Quit', click: () => app.quit() }
  ]);
  tray.setContextMenu(menu);
}

function applyWindowSecurity(win) {
  // Block navigation away from local files
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) e.preventDefault();
  });
  // Block all renderer-initiated window.open() calls
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// The page of a round. The dedication is the same sheet with another round on it.
function loadRound(win, round) {
  popupRound = round;
  if (round === 'dedication') app.store.markDedicationShown();
  win.loadFile(path.join(__dirname, 'renderer', 'popup.html'),
    round === 'dedication' ? { query: { round } } : {});
}

// From the tray: the user asked for this round, so it replaces whatever round
// is on the sheet.
function choosePopup(round) {
  if (popupWin && !popupWin.isDestroyed() && popupRound !== round) loadRound(popupWin, round);
  showPopup(round);
}

// From the timer: a popup that is already open is left as it is.
function showPopup(round = 'practice') {
  // A window that is closing still has its variable for a moment.
  if (popupWin && !popupWin.isDestroyed()) {
    popupWin.focus();
    return;
  }

  // A new install starts with the dedication, once.
  if (app.store.needsDedication()) round = 'dedication';

  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  popupWin = new BrowserWindow({
    width: 380,
    height: 530,
    x: width - 395,
    y: height - 545,
    frame: false,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    backgroundColor: '#CDBFA9',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      devTools: !app.isPackaged,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  applyWindowSecurity(popupWin);
  loadRound(popupWin, round);
  // Only forget the window if no newer one has taken its place meanwhile.
  const popup = popupWin;
  popup.on('closed', () => {
    if (popupWin === popup) popupWin = null;
    // The next popup comes one full interval after this one is put away, so
    // "back in 10 minutes" on the end screen is true.
    app.scheduler.restart(app.store.getSettings().interval, showPopup);
  });
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.focus();
    return;
  }

  settingsWin = new BrowserWindow({
    width: 480,
    height: 700,
    useContentSize: true,
    show: false,
    resizable: false,
    title: 'Settings — Risagana Trainer',
    backgroundColor: '#CDBFA9',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      devTools: !app.isPackaged,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  settingsWin.setMenu(null);
  // The sheet is 480 x 700, set again now that the menu bar is gone. On a
  // screen too short for it, the window is as tall as fits and the page scrolls.
  settingsWin.setContentSize(480, 700);
  const [outerWidth, outerHeight] = settingsWin.getSize();
  const tallest = screen.getPrimaryDisplay().workAreaSize.height - 40;
  if (outerHeight > tallest) settingsWin.setSize(outerWidth, tallest);
  settingsWin.center();
  settingsWin.show();
  applyWindowSecurity(settingsWin);
  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings.html'));
  const settings = settingsWin;
  settings.on('closed', () => { if (settingsWin === settings) settingsWin = null; });
}

// IPC
ipcMain.handle('get-character', () => app.store.pickCharacter());

// The five characters of ありがとう with their strokes. Reading them writes nothing.
ipcMain.handle('get-dedication', () => dedicationRound());

ipcMain.handle('record-result', (_, { romaji, correct }) => {
  if (!VALID_ROMAJI.has(romaji)) return;
  app.store.recordResult(romaji, Boolean(correct));
});

ipcMain.handle('skip-character', (_, { romaji }) => {
  if (!VALID_ROMAJI.has(romaji)) return;
  app.store.recordSkip(romaji);
});

ipcMain.handle('close-popup', () => {
  if (popupWin && !popupWin.isDestroyed()) popupWin.close();
});

ipcMain.handle('get-settings', () => app.store.getSettings());

ipcMain.handle('get-groups', () => groupList());

ipcMain.handle('save-settings', (_, settings) => {
  const interval = Number(settings?.interval);
  if (!VALID_INTERVALS.has(interval)) return;

  const incoming = settings?.enabledGroups;
  if (!Array.isArray(incoming) || incoming.length === 0) return;
  const enabledGroups = incoming.filter(k => VALID_GROUP_KEYS.has(k));
  if (enabledGroups.length === 0) return;

  app.store.saveSettings({ interval, enabledGroups });
  app.scheduler.restart(interval, showPopup);
});

ipcMain.handle('reset-stats', () => app.store.resetStats());

ipcMain.handle('get-stats', () =>
  summarizeStats(app.store.getStats(), app.store.getSettings().enabledGroups));

function setupAutoUpdater() {
  autoUpdater.autoDownload = false;
  autoUpdater.logger = null;

  autoUpdater.on('update-available', (info) => {
    dialog.showMessageBox({
      type: 'info',
      title: 'Update Available',
      message: `Risagana Trainer ${info.version} is available. Install now?`,
      buttons: ['Yes', 'No'],
      defaultId: 0,
      cancelId: 1
    }).then(({ response }) => {
      if (response === 0) autoUpdater.downloadUpdate();
    });
  });

  autoUpdater.on('update-downloaded', () => {
    autoUpdater.quitAndInstall(false, true);
  });

  setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 3000);
}
