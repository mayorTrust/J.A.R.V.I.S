const { app, BrowserWindow, ipcMain, globalShortcut, Notification, session } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createJarvisTray } = require('./tray.cjs');

let mainWindow = null;
let tray = null;
let isQuitting = false;
let core = null; // the J.A.R.V.I.S. core singleton (shared with the Express server)

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
}

async function bootBackendServer() {
  process.env.NODE_ENV = app.isPackaged ? 'production' : process.env.NODE_ENV || 'development';
  const serverUrl = pathToFileURL(path.resolve(__dirname, '..', 'server.js')).href;
  const mod = await import(serverUrl);
  await mod.startServer();
  // Same module URL as server.js uses, so this is the same core instance.
  const coreUrl = pathToFileURL(path.resolve(__dirname, '..', 'core', 'jarvisCore.js')).href;
  core = (await import(coreUrl)).core;
}

function createMainWindow(startHidden = false) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1024,
    minHeight: 700,
    show: !startHidden,
    backgroundColor: '#11100D',
    title: 'J.A.R.V.I.S. — Personal AI Desktop Companion',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Keep the renderer (mic + wake word) alive while the window is hidden in the tray.
      backgroundThrottling: false,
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

  // Allow the microphone for our own local UI only.
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback) => {
    const url = wc.getURL();
    const isOurs = /^http:\/\/(127\.0\.0\.1|localhost):\d+\//.test(url);
    callback(isOurs && (permission === 'media' || permission === 'notifications'));
  });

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

  // "Jarvis!" from anywhere: abort whatever Jarvis is doing and start listening.
  globalShortcut.register('CommandOrControl+Alt+J', () => {
    core?.call('hotkey');
  });

  globalShortcut.register('CommandOrControl+Shift+J', () => {
    if (mainWindow?.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      showWindow();
    }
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
