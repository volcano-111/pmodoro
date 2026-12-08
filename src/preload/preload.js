'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pomodoro', {
  onState: (cb) => ipcRenderer.on('state', (_event, state) => cb(state)),
  onPhaseComplete: (cb) => ipcRenderer.on('phase-complete', (_event, info) => cb(info)),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial),
  toggle: () => ipcRenderer.invoke('timer:toggle'),
  reset: () => ipcRenderer.invoke('timer:reset'),
  skip: () => ipcRenderer.invoke('timer:skip'),
  hideWindow: () => ipcRenderer.send('window:hide'),
  setPanelOpen: (open) => ipcRenderer.send('panel:open', Boolean(open)),
  sendTrayIcon: (dataUrl) => ipcRenderer.send('tray:icon', dataUrl),
  quit: () => ipcRenderer.send('app:quit'),
});
