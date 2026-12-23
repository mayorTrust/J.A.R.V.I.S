import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dns from 'node:dns/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import si from 'systeminformation';
import { logActivity, getAllSettings } from '../database/db.js';
import { eventBus } from '../backend/services/eventBus.js';

const execFileAsync = promisify(execFile);

const WORKSPACE_ROOT = path.resolve(process.env.JARVIS_WORKSPACE_ROOT || process.cwd());
const HOME_DIR = path.resolve(os.homedir());

const FORBIDDEN_ROOTS = [
  'C:\\Windows',
  'C:\\ProgramData',
  '/etc',
  '/boot',
  '/sys',
  '/proc',
  '/dev',
];

export function getAllowedRoots() {
  const settings = getAllSettings();
  const roots = new Set([WORKSPACE_ROOT]);
  if (settings.fullPcAccessEnabled !== false) {
    roots.add(HOME_DIR);
    for (const folder of ['Desktop', 'Documents', 'Downloads', 'Projects', 'Pictures', 'Videos', 'Music']) {
      const candidate = path.join(HOME_DIR, folder);
      if (fsSync.existsSync(candidate)) roots.add(candidate);
    }
  } else if (process.platform === 'win32') {
    for (const folder of ['Desktop', 'Documents', 'Downloads', 'Projects']) {
      const candidate = path.join(HOME_DIR, folder);
      if (fsSync.existsSync(candidate)) roots.add(candidate);
    }
  }
  return [...roots];
}

export function resolveSafePath(inputPath = '.') {
  if (!inputPath || inputPath === '.') {
    return WORKSPACE_ROOT;
  }
  const expanded = String(inputPath).startsWith('~')
    ? path.join(HOME_DIR, String(inputPath).slice(1))
    : String(inputPath);

  const candidate = path.isAbsolute(expanded)
    ? path.resolve(expanded)
    : path.resolve(WORKSPACE_ROOT, expanded);

  const lowerCandidate = candidate.toLowerCase();
  for (const forbidden of FORBIDDEN_ROOTS) {
    const fLow = forbidden.toLowerCase();
    if (lowerCandidate === fLow || lowerCandidate.startsWith(fLow + path.sep)) {
      throw new Error(`Security boundary: protected OS path "${inputPath}" cannot be accessed directly.`);
    }
  }

  const allowed = getAllowedRoots();
  const isInside = allowed.some(
    (root) => candidate === root || candidate.startsWith(root + path.sep)
  );
  if (!isInside) {
    throw new Error(`Access denied: path "${inputPath}" is outside authorized directories (${allowed.join(', ')}).`);
  }
  return candidate;
}

export async function checkInternetConnectivity() {
  try {
    await Promise.race([
      dns.lookup('generativelanguage.googleapis.com'),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DNS timeout')), 2500)),
    ]);
    return { online: true, checkedAt: new Date().toISOString() };
  } catch {
    return { online: false, checkedAt: new Date().toISOString() };
  }
}

export async function getSystemTelemetry() {
  const [load, mem, fsSizes, battery, osInfo, cpu, netStats, processes, internet] = await Promise.all([
    si.currentLoad().catch(() => ({ currentLoad: 0, cpus: [] })),
    si.mem().catch(() => ({ total: os.totalmem(), active: os.totalmem() - os.freemem(), free: os.freemem() })),
    si.fsSize().catch(() => []),
    si.battery().catch(() => ({ hasBattery: false, percent: 100, isCharging: true })),
    si.osInfo().catch(() => ({ platform: process.platform, distro: os.type(), release: os.release(), hostname: os.hostname() })),
    si.cpu().catch(() => ({ manufacturer: '', brand: os.cpus()?.[0]?.model || 'CPU', cores: os.cpus()?.length || 1 })),
    si.networkStats().catch(() => []),
    si.processes().catch(() => ({ all: 0, running: 0, list: [] })),
    checkInternetConnectivity(),
  ]);

  const primaryDisk = fsSizes.find((d) => d.mount === '/' || d.mount === 'C:') || fsSizes[0] || {
    fs: 'Primary',
    size: 0,
    used: 0,
    use: 0,
    mount: '/',
  };

  const activeMem = mem.active || mem.total - mem.available || mem.used || 0;
  const memPercent = mem.total > 0 ? Math.round((activeMem / mem.total) * 1000) / 10 : 0;

  return {
    timestamp: new Date().toISOString(),
    platform: process.platform,
    isWindows: process.platform === 'win32',
    hostname: osInfo.hostname || os.hostname(),
    os: `${osInfo.distro || os.type()} ${osInfo.release || os.release()}`.trim(),
    uptimeSeconds: Math.round(os.uptime()),
    cpu: {
      model: `${cpu.manufacturer ? cpu.manufacturer + ' ' : ''}${cpu.brand}`.trim(),
      cores: cpu.cores || os.cpus().length,
      loadPercent: Math.round((load.currentLoad || 0) * 10) / 10,
    },
    memory: {
      totalBytes: mem.total,
      usedBytes: activeMem,
      freeBytes: mem.available ?? mem.free ?? 0,
      usedPercent: memPercent,
    },
    storage: {
      mount: primaryDisk.mount,
      totalBytes: primaryDisk.size || 0,
      usedBytes: primaryDisk.used || 0,
      usedPercent: Math.round((primaryDisk.use || 0) * 10) / 10,
      volumes: fsSizes.slice(0, 6).map((v) => ({
        fs: v.fs,
        mount: v.mount,
        type: v.type,
        size: v.size,
        used: v.used,
        use: Math.round((v.use || 0) * 10) / 10,
      })),
    },
    battery: {
      hasBattery: Boolean(battery.hasBattery),
      percent: battery.hasBattery ? battery.percent : 100,
      isCharging: battery.hasBattery ? Boolean(battery.isCharging) : true,
      acConnected: battery.hasBattery ? Boolean(battery.acConnected) : true,
    },
    network: {
      online: internet.online,
      interfaces: netStats.slice(0, 3).map((n) => ({
        iface: n.iface,
        rxSec: Math.round(n.rx_sec || 0),
        txSec: Math.round(n.tx_sec || 0),
      })),
    },
    processes: {
      total: processes.all || processes.list?.length || 0,
      running: processes.running || 0,
      top: (processes.list || [])
        .sort((a, b) => (b.cpu || 0) - (a.cpu || 0))
        .slice(0, 30)
        .map((p) => ({
          pid: p.pid,
          name: p.name,
          cpu: Math.round((p.cpu || 0) * 10) / 10,
          mem: Math.round((p.mem || 0) * 10) / 10,
          state: p.state || 'running',
        })),
    },
  };
}

export async function listDirectory(dirPath = '.') {
  const safeDir = resolveSafePath(dirPath);
  const stat = await fs.stat(safeDir);
  if (!stat.isDirectory()) {
    throw new Error('Target path is not a directory.');
  }

  const entries = await fs.readdir(safeDir, { withFileTypes: true });
  const items = await Promise.all(
    entries
      .filter((e) => e.name !== 'node_modules' && e.name !== '.git')
      .slice(0, 250)
      .map(async (entry) => {
        const fullPath = path.join(safeDir, entry.name);
        let size = 0;
        let modifiedAt = null;
        try {
          const s = await fs.stat(fullPath);
          size = s.size;
          modifiedAt = s.mtime.toISOString();
        } catch {
          // ignore unreadable entries
        }
        return {
          name: entry.name,
          path: fullPath,
          relativePath: path.relative(WORKSPACE_ROOT, fullPath) || '.',
          isDirectory: entry.isDirectory(),
          size,
          modifiedAt,
          extension: entry.isDirectory() ? '' : path.extname(entry.name).toLowerCase(),
        };
      })
  );

  items.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const allowedRoots = getAllowedRoots();
  const isRoot = allowedRoots.includes(safeDir);

  return {
    currentPath: safeDir,
    relativePath: safeDir.startsWith(WORKSPACE_ROOT) ? path.relative(WORKSPACE_ROOT, safeDir) || '.' : safeDir,
    parentPath: isRoot ? null : path.dirname(safeDir),
    workspaceRoot: WORKSPACE_ROOT,
    allowedRoots,
    items,
  };
}

export async function searchFiles(query, baseDir = '.', maxResults = 60) {
  const safeDir = resolveSafePath(baseDir);
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return [];

  const results = [];
  async function walk(dir, depth = 0) {
    if (depth > 6 || results.length >= maxResults) return;
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= maxResults) break;
      if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === 'dist') continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.name.toLowerCase().includes(needle)) {
        let size = 0;
        try {
          size = (await fs.stat(fullPath)).size;
        } catch {
          // ignore
        }
        results.push({
          name: entry.name,
          path: fullPath,
          relativePath: fullPath.startsWith(WORKSPACE_ROOT)
            ? path.relative(WORKSPACE_ROOT, fullPath)
            : fullPath,
          isDirectory: entry.isDirectory(),
          size,
        });
      }
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      }
    }
  }

  await walk(safeDir);
  return results;
}

const TEXT_EXTENSIONS = new Set([
  '.txt', '.md', '.js', '.jsx', '.ts', '.tsx', '.json', '.py', '.html', '.css',
  '.scss', '.yml', '.yaml', '.toml', '.env', '.sh', '.ps1', '.bat', '.cjs', '.mjs',
  '.sql', '.xml', '.csv', '.log', '.go', '.rs', '.java', '.c', '.cpp', '.h',
]);

export async function grepFileContents(query, baseDir = '.', maxMatches = 35) {
  const safeDir = resolveSafePath(baseDir);
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return [];

  const matches = [];
  let scannedFiles = 0;

  async function walk(dir, depth = 0) {
    if (depth > 5 || matches.length >= maxMatches || scannedFiles > 600) return;
    let entries = [];
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (matches.length >= maxMatches || scannedFiles > 600) break;
      if (['node_modules', '.git', 'dist', 'build', '.cache'].includes(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
        continue;
      }
      const ext = path.extname(entry.name).toLowerCase();
      if (!TEXT_EXTENSIONS.has(ext)) continue;
      try {
        const s = await fs.stat(fullPath);
        if (s.size > 256 * 1024) continue;
        scannedFiles += 1;
        const content = await fs.readFile(fullPath, 'utf8');
        const lines = content.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(needle)) {
            matches.push({
              path: fullPath,
              relativePath: fullPath.startsWith(WORKSPACE_ROOT)
                ? path.relative(WORKSPACE_ROOT, fullPath)
                : fullPath,
              line: i + 1,
              snippet: lines[i].trim().slice(0, 180),
            });
            if (matches.length >= maxMatches) break;
          }
        }
      } catch {
        // skip unreadable files
      }
    }
  }

  await walk(safeDir);
  return matches;
}

export async function readFileContent(filePath) {
  const safePath = resolveSafePath(filePath);
  const stat = await fs.stat(safePath);
  if (stat.isDirectory()) {
    throw new Error('Cannot read a directory as text.');
  }
  if (stat.size > 512 * 1024) {
    throw new Error('File exceeds 512 KB preview limit.');
  }
  const content = await fs.readFile(safePath, 'utf8');
  return {
    path: safePath,
    relativePath: safePath.startsWith(WORKSPACE_ROOT)
      ? path.relative(WORKSPACE_ROOT, safePath)
      : safePath,
    size: stat.size,
    modifiedAt: stat.mtime.toISOString(),
    content,
  };
}

export async function createFolder(folderPath) {
  const safePath = resolveSafePath(folderPath);
  await fs.mkdir(safePath, { recursive: true });
  logActivity({
    category: 'files',
    action: 'Created folder',
    tier: 'reversible',
    target: path.relative(WORKSPACE_ROOT, safePath) || safePath,
    status: 'completed',
  });
  return { ok: true, path: safePath, relativePath: path.relative(WORKSPACE_ROOT, safePath) || safePath };
}

export async function writeFileContent(filePath, content) {
  const safePath = resolveSafePath(filePath);
  await fs.mkdir(path.dirname(safePath), { recursive: true });
  await fs.writeFile(safePath, String(content ?? ''), 'utf8');
  logActivity({
    category: 'files',
    action: 'Wrote file',
    tier: 'sensitive',
    target: path.relative(WORKSPACE_ROOT, safePath) || safePath,
    status: 'completed',
    details: `${Buffer.byteLength(String(content ?? ''), 'utf8')} bytes`,
  });
  return { ok: true, path: safePath, relativePath: path.relative(WORKSPACE_ROOT, safePath) || safePath };
}

export async function moveOrRenamePath(sourcePath, destinationPath) {
  const safeSource = resolveSafePath(sourcePath);
  const safeDest = resolveSafePath(destinationPath);
  await fs.mkdir(path.dirname(safeDest), { recursive: true });
  await fs.rename(safeSource, safeDest);
  logActivity({
    category: 'files',
    action: 'Moved/renamed path',
    tier: 'sensitive',
    target: `${path.relative(WORKSPACE_ROOT, safeSource)} -> ${path.relative(WORKSPACE_ROOT, safeDest)}`,
    status: 'completed',
  });
  return {
    ok: true,
    from: path.relative(WORKSPACE_ROOT, safeSource),
    to: path.relative(WORKSPACE_ROOT, safeDest),
  };
}

export async function deletePath(targetPath) {
  const safePath = resolveSafePath(targetPath);
  if (safePath === WORKSPACE_ROOT || safePath === HOME_DIR) {
    throw new Error('Cannot delete the workspace or home root directory.');
  }
  const stat = await fs.stat(safePath);
  if (stat.isDirectory()) {
    await fs.rm(safePath, { recursive: true, force: false });
  } else {
    await fs.unlink(safePath);
  }
  logActivity({
    category: 'files',
    action: 'Deleted path',
    tier: 'destructive',
    target: path.relative(WORKSPACE_ROOT, safePath) || safePath,
    status: 'completed',
  });
  return { ok: true, deleted: path.relative(WORKSPACE_ROOT, safePath) || safePath };
}

const APP_MAP = {
  vscode: { win: 'code', linux: 'code', mac: 'Visual Studio Code' },
  'vs code': { win: 'code', linux: 'code', mac: 'Visual Studio Code' },
  code: { win: 'code', linux: 'code', mac: 'Visual Studio Code' },
  terminal: { win: 'wt.exe', linux: 'x-terminal-emulator', mac: 'Terminal' },
  powershell: { win: 'powershell.exe', linux: 'pwsh', mac: 'Terminal' },
  cmd: { win: 'cmd.exe', linux: 'bash', mac: 'Terminal' },
  chrome: { win: 'chrome', linux: 'google-chrome', mac: 'Google Chrome' },
  edge: { win: 'msedge', linux: 'microsoft-edge', mac: 'Microsoft Edge' },
  firefox: { win: 'firefox', linux: 'firefox', mac: 'Firefox' },
  brave: { win: 'brave', linux: 'brave-browser', mac: 'Brave Browser' },
  browser: { win: 'msedge', linux: 'xdg-open', mac: 'Safari' },
  explorer: { win: 'explorer.exe', linux: 'xdg-open', mac: 'Finder' },
  files: { win: 'explorer.exe', linux: 'xdg-open', mac: 'Finder' },
  notepad: { win: 'notepad.exe', linux: 'gedit', mac: 'TextEdit' },
  calculator: { win: 'calc.exe', linux: 'gnome-calculator', mac: 'Calculator' },
  taskmgr: { win: 'taskmgr.exe', linux: 'gnome-system-monitor', mac: 'Activity Monitor' },
  'task manager': { win: 'taskmgr.exe', linux: 'gnome-system-monitor', mac: 'Activity Monitor' },
  settings: { win: 'ms-settings:', linux: 'gnome-control-center', mac: 'System Settings' },
  paint: { win: 'mspaint.exe', linux: 'gimp', mac: 'Preview' },
  spotify: { win: 'spotify', linux: 'spotify', mac: 'Spotify' },
  discord: { win: 'discord', linux: 'discord', mac: 'Discord' },
  slack: { win: 'slack', linux: 'slack', mac: 'Slack' },
  word: { win: 'winword', linux: 'libreoffice', mac: 'Microsoft Word' },
  excel: { win: 'excel', linux: 'libreoffice', mac: 'Microsoft Excel' },
  steam: { win: 'steam', linux: 'steam', mac: 'Steam' },
};

export async function openApplication(appName, args = []) {
  const key = String(appName || '').trim().toLowerCase();
  const mapping = APP_MAP[key];
  const safeArgs = Array.isArray(args) ? args.map(String).slice(0, 6) : [];

  try {
    if (process.platform === 'win32') {
      const target = mapping ? mapping.win : String(appName).trim();
      const child = spawn('cmd.exe', ['/c', 'start', '', target, ...safeArgs], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      logActivity({
        category: 'system',
        action: `Launched ${appName}`,
        tier: 'reversible',
        target,
        status: 'completed',
      });
      return { ok: true, launched: target, platform: 'win32' };
    }

    if (process.platform === 'darwin') {
      const target = mapping ? mapping.mac : String(appName).trim();
      const child = spawn('open', ['-a', target, ...safeArgs], { detached: true, stdio: 'ignore' });
      child.unref();
      logActivity({
        category: 'system',
        action: `Launched ${appName}`,
        tier: 'reversible',
        target,
        status: 'completed',
      });
      return { ok: true, launched: target, platform: 'darwin' };
    }

    const executable = mapping ? mapping.linux : key.replace(/[^a-z0-9._-]/g, '');
    if (!executable) {
      return { ok: false, error: `Invalid application name "${appName}".` };
    }
    await execFileAsync('which', [executable]);
    const child = spawn(executable, safeArgs, { detached: true, stdio: 'ignore' });
    child.unref();
    logActivity({
      category: 'system',
      action: `Launched ${appName}`,
      tier: 'reversible',
      target: executable,
      status: 'completed',
    });
    return { ok: true, launched: executable, platform: process.platform };
  } catch {
    const target = mapping ? mapping[process.platform === 'win32' ? 'win' : 'linux'] : appName;
    logActivity({
      category: 'system',
      action: `Attempted to launch ${appName}`,
      tier: 'reversible',
      target: String(target),
      status: 'error',
      details: `Desktop binary "${target}" is unavailable in this ${process.platform} runtime.`,
    });
    return {
      ok: false,
      platform: process.platform,
      error: `Desktop application "${target}" is not installed in the current ${process.platform} environment. Native Windows launching works directly on your Windows PC.`,
    };
  }
}

export async function listOpenWindows() {
  try {
    if (process.platform === 'win32') {
      const ps = `Get-Process | Where-Object { $_.MainWindowTitle -ne '' } | Select-Object Id, ProcessName, MainWindowTitle | ConvertTo-Json -Compress`;
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        timeout: 6000,
      });
      const parsed = JSON.parse(stdout || '[]');
      const list = (Array.isArray(parsed) ? parsed : [parsed]).filter(Boolean).map((w) => ({
        pid: w.Id,
        processName: w.ProcessName,
        title: w.MainWindowTitle,
      }));
      return { ok: true, windows: list, platform: 'win32' };
    }

    if (process.platform === 'linux') {
      try {
        const { stdout } = await execFileAsync('wmctrl', ['-lp'], { timeout: 3000 });
        const windows = stdout
          .split('\n')
          .filter(Boolean)
          .map((line) => {
            const parts = line.trim().split(/\s+/);
            return {
              id: parts[0],
              pid: Number(parts[2]) || 0,
              processName: parts[3] || 'window',
              title: parts.slice(4).join(' '),
            };
          });
        return { ok: true, windows, platform: 'linux' };
      } catch {
        return { ok: true, windows: [], platform: 'linux', note: 'No X11 desktop window manager active in this environment.' };
      }
    }

    return { ok: true, windows: [], platform: process.platform };
  } catch (err) {
    return { ok: false, windows: [], error: err.message };
  }
}

export async function focusOrCloseWindow(titleQuery, action = 'focus') {
  const q = String(titleQuery || '').trim();
  if (!q) return { ok: false, error: 'Window title or process name is required.' };

  if (process.platform !== 'win32') {
    return {
      ok: false,
      platform: process.platform,
      error: `Window focus/close control requires Windows desktop (currently running on ${process.platform}).`,
    };
  }

  const safeQ = q.replace(/['"`$]/g, '');
  try {
    if (action === 'close') {
      const ps = `Get-Process | Where-Object { $_.MainWindowTitle -like '*${safeQ}*' -or $_.ProcessName -like '*${safeQ}*' } | ForEach-Object { $_.CloseMainWindow() }`;
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 6000 });
    } else {
      const ps = `
        $wshell = New-Object -ComObject wscript.shell;
        $proc = Get-Process | Where-Object { $_.MainWindowTitle -like '*${safeQ}*' -or $_.ProcessName -like '*${safeQ}*' } | Select-Object -First 1;
        if ($proc) { $wshell.AppActivate($proc.Id) } else { exit 1 }
      `;
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 6000 });
    }
    logActivity({
      category: 'system',
      action: `Window ${action}: "${safeQ}"`,
      tier: action === 'close' ? 'sensitive' : 'reversible',
      target: safeQ,
      status: 'completed',
    });
    return { ok: true, action, target: safeQ };
  } catch (err) {
    return { ok: false, error: `Could not ${action} window matching "${safeQ}": ${err.message}` };
  }
}

export async function readClipboard() {
  try {
    if (process.platform === 'win32') {
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Get-Clipboard'], { timeout: 4000 });
      return { ok: true, text: stdout.trimEnd(), platform: 'win32' };
    }
    if (process.platform === 'darwin') {
      const { stdout } = await execFileAsync('pbpaste', [], { timeout: 4000 });
      return { ok: true, text: stdout, platform: 'darwin' };
    }
    for (const [cmd, args] of [['xclip', ['-o', '-selection', 'clipboard']], ['xsel', ['--clipboard', '--output']], ['wl-paste', []]]) {
      try {
        const { stdout } = await execFileAsync(cmd, args, { timeout: 2500 });
        return { ok: true, text: stdout, platform: 'linux' };
      } catch {
        // next
      }
    }
    return { ok: false, text: '', error: 'Clipboard utility unavailable in this headless Linux session.' };
  } catch (err) {
    return { ok: false, text: '', error: err.message };
  }
}

export async function writeClipboard(text) {
  const payload = String(text ?? '');
  try {
    if (process.platform === 'win32') {
      await new Promise((resolve, reject) => {
        const child = spawn('clip.exe');
        child.on('error', reject);
        child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`clip exited ${code}`))));
        child.stdin.write(payload);
        child.stdin.end();
      });
      logActivity({ category: 'system', action: 'Updated system clipboard', tier: 'reversible', target: `${payload.length} chars`, status: 'completed' });
      return { ok: true, length: payload.length };
    }
    if (process.platform === 'darwin') {
      await new Promise((resolve, reject) => {
        const child = spawn('pbcopy');
        child.on('error', reject);
        child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`pbcopy exited ${code}`))));
        child.stdin.write(payload);
        child.stdin.end();
      });
      return { ok: true, length: payload.length };
    }
    return { ok: false, error: 'System clipboard write requires Windows/macOS desktop or X11 clipboard utility.' };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function captureScreenshot() {
  const dir = path.resolve(process.cwd(), 'data', 'screenshots');
  await fs.mkdir(dir, { recursive: true });
  const filename = `jarvis-capture-${Date.now()}.png`;
  const outPath = path.join(dir, filename);

  try {
    if (process.platform === 'win32') {
      const ps = `
        Add-Type -AssemblyName System.Windows.Forms,System.Drawing;
        $bounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds;
        $bmp = New-Object System.Drawing.Bitmap $bounds.Width, $bounds.Height;
        $graphics = [System.Drawing.Graphics]::FromImage($bmp);
        $graphics.CopyFromScreen($bounds.Location, [System.Drawing.Point]::Empty, $bounds.Size);
        $bmp.Save('${outPath.replace(/'/g, "''")}', [System.Drawing.Imaging.ImageFormat]::Png);
        $graphics.Dispose(); $bmp.Dispose();
      `;
      await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 8000 });
      logActivity({ category: 'system', action: 'Captured desktop screenshot', tier: 'reversible', target: filename, status: 'completed' });
      return { ok: true, path: outPath, filename };
    }
    return {
      ok: false,
      platform: process.platform,
      error: `Desktop screen capture requires a graphical Windows desktop session (currently running on ${process.platform}).`,
    };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export async function setScreenBrightness(level) {
  const clamped = Math.max(5, Math.min(100, Math.round(Number(level) || 70)));
  if (process.platform !== 'win32') {
    return {
      ok: false,
      platform: process.platform,
      error: `Display brightness control requires Windows WMI monitor APIs (currently running on ${process.platform}).`,
    };
  }
  try {
    const ps = `(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1, ${clamped})`;
    await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { timeout: 5000 });
    logActivity({ category: 'system', action: `Set display brightness to ${clamped}%`, tier: 'reversible', target: 'Display', status: 'completed' });
    return { ok: true, level: clamped };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

const ALLOWED_DEV_BINARIES = new Set(['git', 'npm', 'node', 'npx', 'ls', 'python3', 'python']);

export async function runSafeDevCommand({ binary, args = [], cwd = '.' }) {
  const bin = String(binary || '').trim();
  if (!ALLOWED_DEV_BINARIES.has(bin)) {
    throw new Error(`Executable "${bin}" is not permitted. Allowed binaries: ${[...ALLOWED_DEV_BINARIES].join(', ')}.`);
  }

  const safeArgs = Array.isArray(args)
    ? args.map((a) => String(a)).filter((a) => !/[;&|`$<>]/.test(a))
    : [];

  const safeCwd = resolveSafePath(cwd);

  try {
    const { stdout, stderr } = await execFileAsync(bin, safeArgs, {
      cwd: safeCwd,
      timeout: 25000,
      maxBuffer: 1024 * 1024,
    });
    const output = [stdout, stderr].filter(Boolean).join('\n').trim();
    logActivity({
      category: 'developer',
      action: `Executed ${bin} ${safeArgs.join(' ')}`,
      tier: bin === 'git' && ['status', 'log', 'diff', 'branch'].includes(safeArgs[0]) ? 'read_only' : 'sensitive',
      target: path.relative(WORKSPACE_ROOT, safeCwd) || '.',
      status: 'completed',
      details: output.slice(0, 400),
    });
    return { ok: true, command: `${bin} ${safeArgs.join(' ')}`, cwd: safeCwd, output };
  } catch (err) {
    const output = [err.stdout, err.stderr, err.message].filter(Boolean).join('\n').trim();
    logActivity({
      category: 'developer',
      action: `Command failed: ${bin} ${safeArgs.join(' ')}`,
      tier: 'sensitive',
      target: path.relative(WORKSPACE_ROOT, safeCwd) || '.',
      status: 'error',
      details: output.slice(0, 400),
    });
    return { ok: false, command: `${bin} ${safeArgs.join(' ')}`, cwd: safeCwd, error: output };
  }
}

const BLOCKED_SHELL_PATTERNS = [
  /\brm\s+-rf\s+\/(\s|$)/i,
  /\bformat\s+[a-z]:/i,
  /\bdel\s+\/s\s+\/q\s+c:\\/i,
  /\bmkfs\b/i,
  /:\(\)\{\s*:\|:&\s*\};:/,
];

export async function runSystemCommand({ command, cwd = '.' }) {
  const cmd = String(command || '').trim();
  if (!cmd) throw new Error('Command cannot be empty.');
  for (const pattern of BLOCKED_SHELL_PATTERNS) {
    if (pattern.test(cmd)) {
      throw new Error('Blocked catastrophic system command by J.A.R.V.I.S. safety protocol.');
    }
  }
  const safeCwd = resolveSafePath(cwd);

  try {
    const isWin = process.platform === 'win32';
    const bin = isWin ? 'powershell.exe' : '/bin/bash';
    const args = isWin ? ['-NoProfile', '-NonInteractive', '-Command', cmd] : ['-lc', cmd];
    const { stdout, stderr } = await execFileAsync(bin, args, {
      cwd: safeCwd,
      timeout: 25000,
      maxBuffer: 1024 * 1024,
    });
    const output = [stdout, stderr].filter(Boolean).join('\n').trim();
    logActivity({
      category: 'system',
      action: `Shell command: ${cmd.slice(0, 90)}`,
      tier: 'sensitive',
      target: safeCwd,
      status: 'completed',
      details: output.slice(0, 400),
    });
    return { ok: true, command: cmd, cwd: safeCwd, output: output.slice(0, 6000) };
  } catch (err) {
    const output = [err.stdout, err.stderr, err.message].filter(Boolean).join('\n').trim();
    logActivity({
      category: 'system',
      action: `Shell command failed: ${cmd.slice(0, 90)}`,
      tier: 'sensitive',
      target: safeCwd,
      status: 'error',
      details: output.slice(0, 400),
    });
    return { ok: false, command: cmd, cwd: safeCwd, error: output.slice(0, 4000) };
  }
}

export async function controlWindowsVolume(level) {
  const clamped = Math.max(0, Math.min(100, Math.round(Number(level) || 50)));
  if (process.platform !== 'win32') {
    return {
      ok: false,
      platform: process.platform,
      error: `System master volume control requires Windows audio APIs (currently running on ${process.platform}).`,
    };
  }
  const psScript = `
    $obj = New-Object -ComObject WScript.Shell;
    for($i=0; $i -lt 50; $i++) { $obj.SendKeys([char]174) };
    $steps = [math]::Round(${clamped} / 2);
    for($i=0; $i -lt $steps; $i++) { $obj.SendKeys([char]175) };
  `;
  await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript]);
  logActivity({
    category: 'system',
    action: `Adjusted system volume to ~${clamped}%`,
    tier: 'reversible',
    target: 'Windows Audio',
    status: 'completed',
  });
  return { ok: true, level: clamped };
}

export async function controlMediaPlayback(action) {
  const keyCodes = {
    play_pause: 179,
    next: 176,
    previous: 177,
    stop: 178,
    mute: 173,
  };
  const code = keyCodes[action];
  if (!code) {
    return { ok: false, error: `Unknown media action "${action}".` };
  }
  if (process.platform !== 'win32') {
    return {
      ok: false,
      platform: process.platform,
      error: `Hardware media key dispatch requires Windows (currently running on ${process.platform}).`,
    };
  }
  const psScript = `(New-Object -ComObject WScript.Shell).SendKeys([char]${code})`;
  await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', psScript]);
  logActivity({
    category: 'system',
    action: `Media playback: ${action}`,
    tier: 'reversible',
    target: 'Windows Media',
    status: 'completed',
  });
  return { ok: true, action };
}

export async function executePowerAction(action) {
  if (process.platform !== 'win32') {
    logActivity({
      category: 'system',
      action: `Power action "${action}" skipped (non-Windows host)`,
      tier: 'destructive',
      target: process.platform,
      status: 'blocked',
    });
    return {
      ok: false,
      platform: process.platform,
      error: `Power action "${action}" only executes on a Windows PC host (currently running on ${process.platform}).`,
    };
  }

  if (action === 'lock') {
    await execFileAsync('rundll32.exe', ['user32.dll,LockWorkStation']);
  } else if (action === 'restart') {
    await execFileAsync('shutdown.exe', ['/r', '/t', '5', '/c', 'J.A.R.V.I.S. authorized restart']);
  } else if (action === 'shutdown') {
    await execFileAsync('shutdown.exe', ['/s', '/t', '5', '/c', 'J.A.R.V.I.S. authorized shutdown']);
  } else {
    return { ok: false, error: `Unsupported power action "${action}".` };
  }

  logActivity({
    category: 'system',
    action: `Executed power action: ${action}`,
    tier: 'destructive',
    target: 'Windows Host',
    status: 'completed',
  });
  eventBus.broadcast('power-action', { action });
  return { ok: true, action };
}

export async function terminateProcess(pid) {
  const numericPid = Number(pid);
  if (!Number.isInteger(numericPid) || numericPid <= 0 || numericPid === process.pid) {
    throw new Error('Invalid or protected process ID.');
  }
  process.kill(numericPid, 'SIGTERM');
  logActivity({
    category: 'system',
    action: `Terminated process PID ${numericPid}`,
    tier: 'destructive',
    target: `PID ${numericPid}`,
    status: 'completed',
  });
  return { ok: true, pid: numericPid };
}

export async function inspectDevProjects() {
  const rootFiles = await fs.readdir(WORKSPACE_ROOT, { withFileTypes: true });
  const projects = [];

  const pkgPath = path.join(WORKSPACE_ROOT, 'package.json');
  if (fsSync.existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(await fs.readFile(pkgPath, 'utf8'));
      projects.push({
        name: pkg.name || path.basename(WORKSPACE_ROOT),
        path: WORKSPACE_ROOT,
        relativePath: '.',
        scripts: pkg.scripts || {},
        dependenciesCount: Object.keys(pkg.dependencies || {}).length,
      });
    } catch {
      // ignore
    }
  }

  for (const entry of rootFiles) {
    if (!entry.isDirectory() || entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
    const subPkg = path.join(WORKSPACE_ROOT, entry.name, 'package.json');
    if (fsSync.existsSync(subPkg)) {
      try {
        const pkg = JSON.parse(await fs.readFile(subPkg, 'utf8'));
        projects.push({
          name: pkg.name || entry.name,
          path: path.join(WORKSPACE_ROOT, entry.name),
          relativePath: entry.name,
          scripts: pkg.scripts || {},
          dependenciesCount: Object.keys(pkg.dependencies || {}).length,
        });
      } catch {
        // ignore
      }
    }
  }

  return projects;
}
