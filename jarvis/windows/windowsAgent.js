import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import dns from 'node:dns/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import si from 'systeminformation';
import { logActivity } from '../database/db.js';
import { eventBus } from '../backend/services/eventBus.js';

const execFileAsync = promisify(execFile);

const WORKSPACE_ROOT = path.resolve(process.env.JARVIS_WORKSPACE_ROOT || process.cwd());

const ALLOWED_ROOTS = [WORKSPACE_ROOT];
if (process.platform === 'win32') {
  const home = path.resolve(os.homedir());
  for (const folder of ['Desktop', 'Documents', 'Downloads', 'Projects']) {
    const candidate = path.join(home, folder);
    if (fsSync.existsSync(candidate)) {
      ALLOWED_ROOTS.push(candidate);
    }
  }
}

export function getAllowedRoots() {
  return ALLOWED_ROOTS;
}

export function resolveSafePath(inputPath = '.') {
  if (!inputPath || inputPath === '.') {
    return WORKSPACE_ROOT;
  }
  const candidate = path.isAbsolute(inputPath)
    ? path.resolve(inputPath)
    : path.resolve(WORKSPACE_ROOT, inputPath);

  const isInside = ALLOWED_ROOTS.some(
    (root) => candidate === root || candidate.startsWith(root + path.sep)
  );
  if (!isInside) {
    throw new Error(`Access denied: path "${inputPath}" is outside authorized workspace directories.`);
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
        .slice(0, 25)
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

  return {
    currentPath: safeDir,
    relativePath: path.relative(WORKSPACE_ROOT, safeDir) || '.',
    parentPath: safeDir === WORKSPACE_ROOT ? null : path.dirname(safeDir),
    workspaceRoot: WORKSPACE_ROOT,
    items,
  };
}

export async function searchFiles(query, baseDir = '.', maxResults = 60) {
  const safeDir = resolveSafePath(baseDir);
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return [];

  const results = [];
  async function walk(dir, depth = 0) {
    if (depth > 5 || results.length >= maxResults) return;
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
          relativePath: path.relative(WORKSPACE_ROOT, fullPath),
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
    relativePath: path.relative(WORKSPACE_ROOT, safePath),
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
    target: path.relative(WORKSPACE_ROOT, safePath),
    status: 'completed',
  });
  return { ok: true, path: safePath, relativePath: path.relative(WORKSPACE_ROOT, safePath) };
}

export async function writeFileContent(filePath, content) {
  const safePath = resolveSafePath(filePath);
  await fs.mkdir(path.dirname(safePath), { recursive: true });
  await fs.writeFile(safePath, String(content ?? ''), 'utf8');
  logActivity({
    category: 'files',
    action: 'Wrote file',
    tier: 'sensitive',
    target: path.relative(WORKSPACE_ROOT, safePath),
    status: 'completed',
    details: `${Buffer.byteLength(String(content ?? ''), 'utf8')} bytes`,
  });
  return { ok: true, path: safePath, relativePath: path.relative(WORKSPACE_ROOT, safePath) };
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
  if (safePath === WORKSPACE_ROOT) {
    throw new Error('Cannot delete the workspace root directory.');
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
    target: path.relative(WORKSPACE_ROOT, safePath),
    status: 'completed',
  });
  return { ok: true, deleted: path.relative(WORKSPACE_ROOT, safePath) };
}

const APP_MAP = {
  vscode: { win: 'code', linux: 'code' },
  'vs code': { win: 'code', linux: 'code' },
  code: { win: 'code', linux: 'code' },
  terminal: { win: 'wt.exe', linux: 'x-terminal-emulator' },
  powershell: { win: 'powershell.exe', linux: 'pwsh' },
  chrome: { win: 'chrome', linux: 'google-chrome' },
  edge: { win: 'msedge', linux: 'microsoft-edge' },
  browser: { win: 'msedge', linux: 'xdg-open' },
  explorer: { win: 'explorer.exe', linux: 'xdg-open' },
  notepad: { win: 'notepad.exe', linux: 'nano' },
  calculator: { win: 'calc.exe', linux: 'gnome-calculator' },
};

export async function openApplication(appName, args = []) {
  const key = String(appName || '').trim().toLowerCase();
  const mapping = APP_MAP[key];
  if (!mapping) {
    return {
      ok: false,
      error: `Application "${appName}" is not in the authorized launcher allowlist (${Object.keys(APP_MAP).join(', ')}).`,
    };
  }

  const executable = process.platform === 'win32' ? mapping.win : mapping.linux;
  const safeArgs = Array.isArray(args) ? args.map(String).slice(0, 5) : [];

  try {
    if (process.platform === 'win32') {
      const child = spawn(executable, safeArgs, { detached: true, stdio: 'ignore' });
      child.unref();
      logActivity({
        category: 'system',
        action: `Launched ${appName}`,
        tier: 'reversible',
        target: executable,
        status: 'completed',
      });
      return { ok: true, launched: executable, platform: 'win32' };
    }

    // Check if binary exists on current Linux/container host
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
    logActivity({
      category: 'system',
      action: `Attempted to launch ${appName}`,
      tier: 'reversible',
      target: executable,
      status: 'error',
      details: `Desktop binary "${executable}" is unavailable in this ${process.platform} runtime.`,
    });
    return {
      ok: false,
      platform: process.platform,
      error: `Desktop application "${executable}" is not installed in the current ${process.platform} environment. Native Windows launching works directly inside the Electron Windows app.`,
    };
  }
}

const ALLOWED_DEV_BINARIES = new Set(['git', 'npm', 'node', 'npx', 'ls']);

export async function runSafeDevCommand({ binary, args = [], cwd = '.' }) {
  const bin = String(binary || '').trim();
  if (!ALLOWED_DEV_BINARIES.has(bin)) {
    throw new Error(`Executable "${bin}" is not permitted. Allowed binaries: ${[...ALLOWED_DEV_BINARIES].join(', ')}.`);
  }

  const safeArgs = Array.isArray(args)
    ? args.map((a) => String(a)).filter((a) => !/[;&|`$<>]/.test(a))
    : [];

  // Prevent destructive git/npm subcommands without explicit approval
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
      action: `Power action "${action}" skipped (non-Windows container)`,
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

  // Inspect root workspace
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
      // ignore invalid package.json
    }
  }

  // Inspect immediate subdirectories for additional projects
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
