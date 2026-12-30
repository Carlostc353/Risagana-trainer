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
const { buildPool, summarizeStats, dedicationRound, groupList, INTERVALS } = require('./src/store');
const VALID_ROMAJI = new Set(Object.keys(buildPool(Object.keys(GROUPS))));
const VALID_INTERVALS = new Set(INTERVALS);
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
  // windows through here: as the timer does, and as the tray does.
  app.windows = {
    showPopup,
    practiceNow: () => choosePopup('practice'),
    showDedication: () => choosePopup('dedication'),
    openSettings: (tallest) => openSettings(tallest)
  };

  // The default menu is never seen, but its shortcuts work: zoom, which then
  // sticks between runs, and reload, which would restart a round. In
  // development it stays, for the developer tools.
  if (app.isPackaged) Menu.setApplicationMenu(null);

  setupTray();
  app.scheduler.start(app.store.getSettings().interval, showPopup);
  // A new install opens on the dedication, so starting the app shows something.
  if (app.store.needsDedication()) choosePopup('dedication');
  if (app.isPackaged) setupAutoUpdater();
});

// Starting the app while it is already running asks for a round, like
// "Practice now". Before, it did nothing that could be seen.
app.on('second-instance', () => {
  if (app.store) choosePopup('practice');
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
    { label: 'Practice now', click: () => choosePopup('practice') },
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
  // Both sheets have a fixed size. A zoom level left over from an earlier run
  // would cut them off.
  win.webContents.on('did-finish-load', () => win.webContents.setZoomFactor(1));
}

// The page of a round. The dedication is the same sheet with another round on it.
function loadRound(win, round) {
  popupRound = round;
  if (round === 'dedication') app.store.markDedicationShown();
  win.loadFile(path.join(__dirname, 'renderer', 'popup.html'),
    round === 'dedication' ? { query: { round } } : {});
}

// A window that is closing still has its variable for a moment.
function popupIsOpen() {
  return popupWin !== null && !popupWin.isDestroyed();
}

// From the tray, or from starting the app: the user asked for this round. It
// replaces whatever round is on the sheet, and the sheet comes to the front
// with the keyboard.
function choosePopup(round) {
  if (!popupIsOpen()) return createPopup(round, true);
  if (popupRound !== round) loadRound(popupWin, round);
  popupWin.show();
}

// From the timer: nobody asked. The sheet arrives without taking the
// keyboard, so what is being typed somewhere else never reaches it, and a
// popup that is already open is left as it is.
function showPopup() {
  if (!popupIsOpen()) createPopup('practice', false);
}

function createPopup(round, withKeyboard) {
  // A new install starts with the dedication, once.
  if (app.store.needsDedication()) round = 'dedication';

  const { width, height } = screen.getPrimaryDisplay().workAreaSize;

  popupWin = new BrowserWindow({
    width: 380,
    height: 530,
    x: width - 395,
    y: height - 545,
    show: false,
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
  popup.once('ready-to-show', () => (withKeyboard ? popup.show() : popup.showInactive()));
  popup.on('closed', () => {
    if (popupWin === popup) popupWin = null;
    // The next popup comes one full interval after this one is put away, so
    // "back in 10 minutes" on the end screen is true.
    app.scheduler.restart(app.store.getSettings().interval, showPopup);
  });
}

// tallest: how tall the window may be. The visual check tool passes a small
// number to try a short screen.
function openSettings(tallest = screen.getPrimaryDisplay().workAreaSize.height - 40) {
  if (settingsWin && !settingsWin.isDestroyed()) {
    settingsWin.focus();
    return;
  }

  settingsWin = new BrowserWindow({
    width: 480,
    height: 700,
    useContentSize: true,
    show: false,
    maximizable: false,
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
  // screen too short for it, the window is as tall as fits and the page
  // scrolls. Only then is the size fixed: a window that cannot be resized
  // ignores setSize.
  settingsWin.setContentSize(480, 700);
  const [outerWidth, outerHeight] = settingsWin.getSize();
  if (outerHeight > tallest) settingsWin.setSize(outerWidth, tallest);
  settingsWin.setResizable(false);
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

  // Anything but a plain true or false leaves the sound as it was.
  const pencilSound = typeof settings.pencilSound === 'boolean'
    ? settings.pencilSound
    : app.store.getSettings().pencilSound;

  app.store.saveSettings({ interval, enabledGroups, pencilSound });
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
