const { app, BrowserWindow, ipcMain, globalShortcut, Notification } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createJarvisTray } = require('./tray.cjs');

let mainWindow = null;
let tray = null;
let isQuitting = false;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

async function bootBackendServer() {
  process.env.NODE_ENV = app.isPackaged ? 'production' : process.env.NODE_ENV || 'development';
  const serverUrl = pathToFileURL(path.resolve(__dirname, '..', 'server.js')).href;
  const mod = await import(serverUrl);
  await mod.startServer();
}

function createMainWindow(startHidden = false) {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1080,
    minHeight: 720,
    show: !startHidden,
    backgroundColor: '#FFFFFF',
    title: 'J.A.R.V.I.S. MK-VII — Neural PC Command HUD',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const port = process.env.PORT || 3000;
  mainWindow.loadURL(`http://127.0.0.1:${port}`);

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });
}

function showWindow() {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

app.on('second-instance', () => {
  showWindow();
});

app.whenReady().then(async () => {
  const startHidden = process.argv.includes('--hidden');
  try {
    await bootBackendServer();
  } catch (err) {
    console.error('Backend boot error:', err);
  }

  createMainWindow(startHidden);
  tray = createJarvisTray({
    onOpen: showWindow,
    onToggleVoice: () => {
      showWindow();
      mainWindow?.webContents.send('jarvis:toggle-voice');
    },
    onNavigate: (page) => {
      showWindow();
      mainWindow?.webContents.send('jarvis:navigate', page);
    },
    onQuit: () => {
      isQuitting = true;
      app.quit();
    },
    getAutoLaunch: () => app.getLoginItemSettings().openAtLogin,
    setAutoLaunch: (enabled) => {
      app.setLoginItemSettings({
        openAtLogin: Boolean(enabled),
        args: ['--hidden'],
      });
    },
  });

  globalShortcut.register('CommandOrControl+Shift+J', () => {
    if (mainWindow?.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      showWindow();
    }
  });

  globalShortcut.register('CommandOrControl+Alt+J', () => {
    showWindow();
    mainWindow?.webContents.send('jarvis:toggle-voice');
  });
});

ipcMain.handle('jarvis:get-desktop-info', () => ({
  isElectron: true,
  platform: process.platform,
  autoLaunch: app.getLoginItemSettings().openAtLogin,
  version: app.getVersion(),
}));

ipcMain.handle('jarvis:set-auto-launch', (_evt, enabled) => {
  app.setLoginItemSettings({
    openAtLogin: Boolean(enabled),
    args: ['--hidden'],
  });
  return { ok: true, autoLaunch: app.getLoginItemSettings().openAtLogin };
});

ipcMain.handle('jarvis:minimize-to-tray', () => {
  mainWindow?.hide();
  return { ok: true };
});

ipcMain.handle('jarvis:notify', (_evt, { title, body }) => {
  if (Notification.isSupported()) {
    new Notification({ title: title || 'J.A.R.V.I.S.', body: body || '' }).show();
  }
  return { ok: true };
});

app.on('before-quit', () => {
  isQuitting = true;
  globalShortcut.unregisterAll();
  if (tray) tray.destroy();
});
