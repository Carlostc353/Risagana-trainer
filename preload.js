const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getCharacter:   () => ipcRenderer.invoke('get-character'),
  getDedication:  () => ipcRenderer.invoke('get-dedication'),
  recordResult:   (data) => ipcRenderer.invoke('record-result', data),
  skipCharacter:  (data) => ipcRenderer.invoke('skip-character', data),
  closePopup:     () => ipcRenderer.invoke('close-popup'),
  getSettings:    () => ipcRenderer.invoke('get-settings'),
  getGroups:      () => ipcRenderer.invoke('get-groups'),
  saveSettings:   (s) => ipcRenderer.invoke('save-settings', s),
  resetStats:     () => ipcRenderer.invoke('reset-stats'),
  getStats:       () => ipcRenderer.invoke('get-stats'),
});
