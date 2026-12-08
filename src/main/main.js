'use strict';

const path = require('node:path');

const {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  Notification,
  globalShortcut,
  screen,
} = require('electron');

const { createTimer } = require('./timer');
const { createSettingsStore } = require('./settings');
const { describePhaseComplete } = require('./notify');
const { createTray } = require('./tray');
const { tooltipFor } = require('./tray-text');
const { clampRect, panelBounds } = require('./window-position');

const WIDTH = 320;
const HEIGHT = 180;
const PANEL_HEIGHT = 330;
const MARGIN = 24;
const APP_ID = 'com.pomodoromini.app';

let win = null;
let store = null;
let timer = null;
let tray = null;
let tickTimer = null;
let boundsTimer = null;
let panelState = null;
let lastSessionKey = '';
let isQuitting = false;

function workAreaFor(point) {
  return screen.getDisplayNearestPoint(point).workArea;
}

function defaultPosition(area) {
  return {
    x: area.x + area.width - WIDTH - MARGIN,
    y: area.y + area.height - HEIGHT - MARGIN,
  };
}

function statePayload() {
  return { timer: timer.getState(), settings: store.get() };
}

function pushState() {
  const payload = statePayload();
  if (win && !win.isDestroyed()) {
    win.webContents.send('state', payload);
  }
  if (tray) {
    tray.setTooltip(tooltipFor(payload));
  }
}

function persistSession(force) {
  if (!timer || !store) return;
  const session = timer.serialize();
  const key = [
    session.phase,
    session.status,
    session.completedInRound,
    Math.floor(session.remainingMs / 60_000),
    session.endsAt || '',
  ].join('|');
  if (force || key !== lastSessionKey) {
    store.saveSession(session);
    lastSessionKey = key;
  }
}

function handlePhaseComplete(info) {
  const message = describePhaseComplete(info, store.get());
  if (message) {
    try {
      if (Notification.isSupported()) {
        new Notification({ title: message.title, body: message.body, silent: false }).show();
      }
    } catch {
      // 通知失败不影响计时
    }
  }
  if (win && !win.isDestroyed()) {
    win.webContents.send('phase-complete', info);
  }
  persistSession(true);
  pushState();
}

function toggleTimer() {
  if (!timer) return;
  timer.toggle();
  persistSession(true);
  pushState();
}

function resetTimer() {
  if (!timer) return;
  timer.reset();
  persistSession(true);
  pushState();
}

function skipTimer() {
  if (!timer) return;
  timer.skip();
  persistSession(true);
  pushState();
}

function showWindow() {
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function openSettings() {
  showWindow();
  if (win && !win.isDestroyed()) win.webContents.send('open-settings');
}

function createTrayIcon() {
  tray = createTray({
    tooltip: tooltipFor(statePayload()),
    onToggle: toggleTimer,
    onSkip: skipTimer,
    onReset: resetTimer,
    onSettings: openSettings,
    onShow: showWindow,
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
  });
}

function createWindow() {
  const saved = store.loadWindowBounds();
  let position;
  if (saved) {
    position = clampRect(saved, workAreaFor({ x: saved.x, y: saved.y }));
  } else {
    const area = screen.getPrimaryDisplay().workArea;
    position = defaultPosition(area);
  }

  win = new BrowserWindow({
    x: position.x,
    y: position.y,
    width: WIDTH,
    height: HEIGHT,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  win.setAlwaysOnTop(true, 'floating');
  win.setSkipTaskbar(true);
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));

  win.once('ready-to-show', () => {
    win.show();
    pushState();
  });
  win.webContents.on('did-finish-load', pushState);

  win.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      win.hide();
    }
  });

  win.on('move', scheduleBoundsSave);
  win.on('resize', scheduleBoundsSave);
  win.on('closed', () => {
    win = null;
  });
}

function scheduleBoundsSave() {
  clearTimeout(boundsTimer);
  boundsTimer = setTimeout(() => {
    if (!win || win.isDestroyed() || !store) return;
    const bounds = win.getBounds();
    store.saveWindowBounds({ x: bounds.x, y: bounds.y, width: WIDTH, height: HEIGHT });
  }, 500);
}

function registerIpc() {
  ipcMain.handle('settings:get', () => store.get());

  ipcMain.handle('settings:update', (_event, partial) => {
    const next = store.update(partial);
    timer.applySettings(next);
    persistSession(true);
    pushState();
    return next;
  });

  ipcMain.handle('timer:toggle', () => {
    toggleTimer();
  });

  ipcMain.handle('timer:reset', () => {
    timer.reset();
    persistSession(true);
    pushState();
  });

  ipcMain.handle('timer:skip', () => {
    timer.skip();
    persistSession(true);
    pushState();
  });

  ipcMain.on('window:hide', () => {
    if (win && !win.isDestroyed()) win.hide();
  });

  ipcMain.on('panel:open', (_event, open) => {
    if (!win || win.isDestroyed()) return;
    const current = win.getBounds();
    const area = workAreaFor(current);

    if (open) {
      if (panelState) return;
      const placed = panelBounds(current, area, PANEL_HEIGHT);
      panelState = {
        anchor: { x: current.x, y: current.y, width: WIDTH, height: HEIGHT },
        placed,
      };
      win.setBounds(placed);
      return;
    }

    let next;
    if (panelState && current.x === panelState.placed.x && current.y === panelState.placed.y) {
      next = panelBounds(panelState.anchor, area, HEIGHT);
    } else {
      next = clampRect({ x: current.x, y: current.y, width: WIDTH, height: HEIGHT }, area);
    }
    panelState = null;
    win.setBounds(next);
  });

  ipcMain.on('tray:icon', (_event, dataUrl) => {
    if (tray && typeof dataUrl === 'string') tray.setIcon(dataUrl);
  });

  ipcMain.on('menu:popup', () => {
    if (tray) tray.popup();
  });

  ipcMain.on('app:quit', () => {
    isQuitting = true;
    app.quit();
  });
}

function init() {
  app.setAppUserModelId(APP_ID);
  Menu.setApplicationMenu(null);

  store = createSettingsStore({
    filePath: path.join(app.getPath('userData'), 'settings.json'),
  });
  timer = createTimer({
    settings: store.get(),
    savedState: store.loadSession(),
    onPhaseComplete: handlePhaseComplete,
  });

  createWindow();
  createTrayIcon();
  registerIpc();

  tickTimer = setInterval(() => {
    timer.tick();
    pushState();
    persistSession(false);
  }, 200);

  globalShortcut.register('Control+Alt+P', toggleTimer);

  persistSession(true);
}

const gotLock = app.requestSingleInstanceLock();

if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  });

  app.whenReady().then(init);
}

app.on('window-all-closed', () => {
  // 托盘常驻，窗口关闭不退出应用
});

app.on('before-quit', () => {
  isQuitting = true;
  clearInterval(tickTimer);
  persistSession(true);
  if (tray) {
    tray.destroy();
    tray = null;
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});
