import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { getAllSettings, updateSettings, logActivity } from '../database/db.js';

const execFileAsync = promisify(execFile);
const REGISTRY_RUN_KEY = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const APP_RUN_NAME = 'JARVISCompanion';

export async function getStartupStatus() {
  const settings = getAllSettings();
  if (process.platform !== 'win32') {
    return {
      platform: process.platform,
      supportedNative: false,
      enabled: Boolean(settings.autoLaunchOnBoot),
      method: 'Electron Login Item / Windows Registry (active when running on Windows)',
    };
  }

  try {
    const { stdout } = await execFileAsync('reg.exe', ['query', REGISTRY_RUN_KEY, '/v', APP_RUN_NAME]);
    const isRegistered = stdout.includes(APP_RUN_NAME);
    return {
      platform: 'win32',
      supportedNative: true,
      enabled: isRegistered,
      method: 'HKCU Run Registry Key',
    };
  } catch {
    return {
      platform: 'win32',
      supportedNative: true,
      enabled: false,
      method: 'HKCU Run Registry Key',
    };
  }
}

export async function setWindowsStartup(enabled) {
  updateSettings({ autoLaunchOnBoot: Boolean(enabled) });

  if (process.platform !== 'win32') {
    logActivity({
      category: 'system',
      action: enabled ? 'Configured Windows startup preference (pending Windows runtime)' : 'Disabled Windows startup preference',
      tier: 'sensitive',
      target: 'Windows Boot Configuration',
      status: 'completed',
      details: `Running on ${process.platform}; preference persisted for Windows desktop launch.`,
    });
    return {
      ok: true,
      enabled: Boolean(enabled),
      appliedToRegistry: false,
      message: `Startup preference saved. Native Windows Registry integration applies automatically when running on Windows.`,
    };
  }

  try {
    if (enabled) {
      const electronExe = process.execPath;
      const appPath = path.resolve(process.cwd());
      const commandValue = `"${electronExe}" "${appPath}" --hidden`;
      await execFileAsync('reg.exe', [
        'add',
        REGISTRY_RUN_KEY,
        '/v',
        APP_RUN_NAME,
        '/t',
        'REG_SZ',
        '/d',
        commandValue,
        '/f',
      ]);
    } else {
      await execFileAsync('reg.exe', ['delete', REGISTRY_RUN_KEY, '/v', APP_RUN_NAME, '/f']);
    }

    logActivity({
      category: 'system',
      action: enabled ? 'Enabled Windows boot auto-launch' : 'Disabled Windows boot auto-launch',
      tier: 'sensitive',
      target: REGISTRY_RUN_KEY,
      status: 'completed',
    });

    return {
      ok: true,
      enabled: Boolean(enabled),
      appliedToRegistry: true,
      message: enabled
        ? 'J.A.R.V.I.S. has been registered to start automatically when Windows boots.'
        : 'J.A.R.V.I.S. has been removed from Windows startup.',
    };
  } catch (err) {
    logActivity({
      category: 'system',
      action: 'Failed to update Windows startup registry',
      tier: 'sensitive',
      target: REGISTRY_RUN_KEY,
      status: 'error',
      details: err.message,
    });
    return {
      ok: false,
      enabled: Boolean(enabled),
      appliedToRegistry: false,
      error: err.message,
    };
  }
}
