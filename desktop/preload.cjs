const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('jarvisDesktop', {
  isElectron: true,
  getDesktopInfo: () => ipcRenderer.invoke('jarvis:get-desktop-info'),
  setAutoLaunch: (enabled) => ipcRenderer.invoke('jarvis:set-auto-launch', Boolean(enabled)),
  minimizeToTray: () => ipcRenderer.invoke('jarvis:minimize-to-tray'),
  notify: (title, body) => ipcRenderer.invoke('jarvis:notify', { title, body }),
  onToggleVoice: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('jarvis:toggle-voice', handler);
    return () => ipcRenderer.removeListener('jarvis:toggle-voice', handler);
  },
  onNavigate: (callback) => {
    const handler = (_event, page) => callback(page);
    ipcRenderer.on('jarvis:navigate', handler);
    return () => ipcRenderer.removeListener('jarvis:navigate', handler);
  },
});
