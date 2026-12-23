import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import si from 'systeminformation';
import {
  setPcKnowledge,
  getAllPcKnowledge,
  replaceFileIndexBatch,
  queryIndexedFiles,
  getFileIndexStats,
  logActivity,
} from '../database/db.js';
import { eventBus } from '../backend/services/eventBus.js';

const execFileAsync = promisify(execFile);

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.next',
  '.nuxt',
  '.cache',
  '.npm',
  '.yarn',
  '.pnpm-store',
  'dist',
  'build',
  '__pycache__',
  '.venv',
  'venv',
  'AppData',
  '$Recycle.Bin',
  'System Volume Information',
  'Windows',
  'ProgramData',
  '.Trash',
  'Library',
]);

let scanInProgress = false;

export function isScanRunning() {
  return scanInProgress;
}

export function getPcScanRoots() {
  const roots = new Set();
  const workspaceRoot = path.resolve(process.env.JARVIS_WORKSPACE_ROOT || process.cwd());
  roots.add(workspaceRoot);

  const home = path.resolve(os.homedir());
  const candidates = [
    'Desktop',
    'Documents',
    'Downloads',
    'Projects',
    'Pictures',
    'Videos',
    'Music',
    'Code',
    'workspace',
  ];

  for (const name of candidates) {
    const dir = path.join(home, name);
    if (fsSync.existsSync(dir)) {
      roots.add(dir);
    }
  }
  return [...roots];
}

async function discoverInstalledApps() {
  const apps = new Map();

  if (process.platform === 'win32') {
    try {
      const ps = `
        $paths = @(
          'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
          'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
          'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
        );
        Get-ItemProperty $paths -ErrorAction SilentlyContinue |
          Where-Object { $_.DisplayName } |
          Select-Object -First 150 DisplayName, DisplayVersion, Publisher, InstallLocation |
          ConvertTo-Json -Compress
      `;
      const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
        timeout: 12000,
        maxBuffer: 2 * 1024 * 1024,
      });
      const parsed = JSON.parse(stdout || '[]');
      const list = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of list) {
        if (!item?.DisplayName) continue;
        const name = String(item.DisplayName).trim();
        if (!apps.has(name.toLowerCase())) {
          apps.set(name.toLowerCase(), {
            name,
            version: item.DisplayVersion || '',
            publisher: item.Publisher || '',
            location: item.InstallLocation || '',
            source: 'windows-registry',
          });
        }
      }
    } catch {
      // fallback to scanning Program Files
      for (const base of ['C:\\Program Files', 'C:\\Program Files (x86)']) {
        try {
          const entries = await fs.readdir(base, { withFileTypes: true });
          for (const e of entries.slice(0, 60)) {
            if (e.isDirectory()) {
              apps.set(e.name.toLowerCase(), {
                name: e.name,
                version: '',
                publisher: '',
                location: path.join(base, e.name),
                source: 'program-files',
              });
            }
          }
        } catch {
          // ignore
        }
      }
    }
  } else if (process.platform === 'darwin') {
    try {
      const entries = await fs.readdir('/Applications');
      for (const e of entries) {
        if (e.endsWith('.app')) {
          const name = e.replace(/\.app$/, '');
          apps.set(name.toLowerCase(), {
            name,
            version: '',
            publisher: '',
            location: path.join('/Applications', e),
            source: 'macos-applications',
          });
        }
      }
    } catch {
      // ignore
    }
  } else {
    // Linux: inspect .desktop files & common CLI dev/desktop tools
    for (const dir of ['/usr/share/applications', path.join(os.homedir(), '.local/share/applications')]) {
      try {
        const files = await fs.readdir(dir);
        for (const f of files.slice(0, 120)) {
          if (!f.endsWith('.desktop')) continue;
          try {
            const raw = await fs.readFile(path.join(dir, f), 'utf8');
            const nameMatch = raw.match(/^Name=(.+)$/m);
            const execMatch = raw.match(/^Exec=(.+)$/m);
            if (nameMatch) {
              const name = nameMatch[1].trim();
              apps.set(name.toLowerCase(), {
                name,
                version: '',
                publisher: '',
                location: execMatch ? execMatch[1].trim().split(' ')[0] : f,
                source: 'linux-desktop',
              });
            }
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }
    }

    // Also probe key installed CLI / runtime tools so J.A.R.V.I.S. knows what dev tools are on this machine
    const commonTools = [
      'node', 'npm', 'python3', 'git', 'docker', 'code', 'google-chrome', 'chromium',
      'firefox', 'curl', 'ffmpeg', 'sqlite3', 'gh', 'bun', 'cargo', 'go', 'java', 'gcc',
    ];
    await Promise.all(
      commonTools.map(async (tool) => {
        try {
          const { stdout } = await execFileAsync('which', [tool], { timeout: 2000 });
          const binPath = stdout.trim();
          if (binPath && !apps.has(tool)) {
            apps.set(tool, {
              name: tool,
              version: '',
              publisher: 'System Tool',
              location: binPath,
              source: 'path-binary',
            });
          }
        } catch {
          // not installed
        }
      })
    );
  }

  return [...apps.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function indexPcFiles({ maxFiles = 5000, maxDepth = 5 } = {}) {
  const roots = getPcScanRoots();
  const entries = [];
  const seen = new Set();

  async function walk(dir, depth) {
    if (depth > maxDepth || entries.length >= maxFiles) return;
    let items;
    try {
      items = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const item of items) {
      if (entries.length >= maxFiles) break;
      if (SKIP_DIRS.has(item.name)) continue;
      if (item.name.startsWith('.') && depth > 1) continue;

      const fullPath = path.join(dir, item.name);
      if (seen.has(fullPath)) continue;
      seen.add(fullPath);

      let size = 0;
      let modifiedAt = null;
      try {
        const s = await fs.stat(fullPath);
        size = s.size;
        modifiedAt = s.mtime.toISOString();
      } catch {
        continue;
      }

      const isDir = item.isDirectory();
      entries.push({
        path: fullPath,
        name: item.name,
        ext: isDir ? '' : path.extname(item.name).toLowerCase(),
        dir,
        size,
        isDir,
        modifiedAt,
      });

      if (isDir) {
        await walk(fullPath, depth + 1);
      }
    }
  }

  for (const root of roots) {
    await walk(root, 0);
  }

  const count = replaceFileIndexBatch(entries);
  return { indexedCount: count, roots };
}

export async function scanPcKnowledge({ includeFiles = true } = {}) {
  if (scanInProgress) {
    return { ok: true, alreadyRunning: true, profile: getCachedPcProfile() };
  }
  scanInProgress = true;
  eventBus.broadcast('pc-scan-status', { scanning: true });

  try {
    const [systemInfo, cpu, mem, graphics, osInfo, disks, netIfaces, battery, audio, apps] =
      await Promise.all([
        si.system().catch(() => ({})),
        si.cpu().catch(() => ({})),
        si.mem().catch(() => ({ total: os.totalmem(), available: os.freemem() })),
        si.graphics().catch(() => ({ controllers: [], displays: [] })),
        si.osInfo().catch(() => ({})),
        si.fsSize().catch(() => []),
        si.networkInterfaces().catch(() => []),
        si.battery().catch(() => ({ hasBattery: false })),
        si.audio().catch(() => []),
        discoverInstalledApps().catch(() => []),
      ]);

    const userInfo = (() => {
      try {
        return os.userInfo();
      } catch {
        return { username: process.env.USER || process.env.USERNAME || 'user', homedir: os.homedir() };
      }
    })();

    const hardware = {
      manufacturer: systemInfo.manufacturer || '',
      model: systemInfo.model || '',
      hostname: osInfo.hostname || os.hostname(),
      username: userInfo.username,
      homedir: os.homedir(),
      workspaceRoot: path.resolve(process.env.JARVIS_WORKSPACE_ROOT || process.cwd()),
      platform: process.platform,
      arch: os.arch(),
      os: `${osInfo.distro || os.type()} ${osInfo.release || os.release()}`.trim(),
      kernel: osInfo.kernel || '',
      cpu: {
        brand: `${cpu.manufacturer ? cpu.manufacturer + ' ' : ''}${cpu.brand || os.cpus()?.[0]?.model || 'CPU'}`.trim(),
        physicalCores: cpu.physicalCores || os.cpus().length,
        cores: cpu.cores || os.cpus().length,
        speedGhz: cpu.speed || 0,
      },
      memoryTotalBytes: mem.total || os.totalmem(),
      gpus: (graphics.controllers || []).map((g) => ({
        vendor: g.vendor || '',
        model: g.model || 'Integrated Graphics',
        vramMb: g.vram || 0,
      })),
      displays: (graphics.displays || []).map((d) => ({
        model: d.model || 'Display',
        resolutionX: d.resolutionX || d.currentResX || 0,
        resolutionY: d.resolutionY || d.currentResY || 0,
        main: Boolean(d.main),
      })),
      disks: disks.slice(0, 8).map((d) => ({
        fs: d.fs,
        mount: d.mount,
        type: d.type,
        size: d.size,
        used: d.used,
        usePercent: Math.round((d.use || 0) * 10) / 10,
      })),
      network: (Array.isArray(netIfaces) ? netIfaces : [])
        .filter((n) => !n.internal && (n.ip4 || n.ip6))
        .slice(0, 6)
        .map((n) => ({
          iface: n.iface,
          type: n.type || 'wired',
          ip4: n.ip4 || '',
          mac: n.mac || '',
          speedMbps: n.speed || 0,
        })),
      battery: {
        hasBattery: Boolean(battery.hasBattery),
        percent: battery.hasBattery ? battery.percent : 100,
        isCharging: Boolean(battery.isCharging),
      },
      audioDevices: (Array.isArray(audio) ? audio : []).slice(0, 6).map((a) => a.name || a.type).filter(Boolean),
    };

    const userFolders = getPcScanRoots();

    setPcKnowledge('hardware', 'system', hardware);
    setPcKnowledge('installed_apps', 'software', apps);
    setPcKnowledge('user_folders', 'files', userFolders);

    let fileIndexSummary = getFileIndexStats();
    if (includeFiles) {
      const idx = await indexPcFiles();
      fileIndexSummary = { ...getFileIndexStats(), scannedRoots: idx.roots };
    }
    setPcKnowledge('file_index_summary', 'files', fileIndexSummary);

    logActivity({
      category: 'system',
      action: 'Completed deep PC Knowledge Matrix scan',
      tier: 'read_only',
      target: hardware.hostname,
      status: 'completed',
      details: `${apps.length} apps · ${fileIndexSummary.filesCount} files indexed across ${userFolders.length} roots`,
    });

    const profile = getCachedPcProfile();
    eventBus.broadcast('pc-scan-status', { scanning: false, profile });
    return { ok: true, profile };
  } finally {
    scanInProgress = false;
  }
}

export function getCachedPcProfile() {
  const knowledge = getAllPcKnowledge();
  const fileStats = getFileIndexStats();
  return {
    hardware: knowledge.hardware?.value || null,
    installedApps: knowledge.installed_apps?.value || [],
    userFolders: knowledge.user_folders?.value || getPcScanRoots(),
    fileIndex: fileStats,
    lastScannedAt: knowledge.hardware?.updated_at || null,
    scanning: scanInProgress,
  };
}

export function searchPcFileIndex(query, options = {}) {
  return queryIndexedFiles({ query, ...options });
}

/**
 * Generates a compact, information-dense PC Awareness Brief injected into
 * J.A.R.V.I.S.'s cognitive context so J.A.R.V.I.S. genuinely knows the PC.
 */
export function getPcAwarenessBrief() {
  const profile = getCachedPcProfile();
  const hw = profile.hardware;
  if (!hw) {
    return `Host: ${os.hostname()} (${process.platform} ${os.arch()}), Workspace: ${process.cwd()}. Deep PC scan not yet completed (use scan_pc_knowledge tool if needed).`;
  }

  const ramGb = Math.round((hw.memoryTotalBytes / 1024 ** 3) * 10) / 10;
  const gpuStr = hw.gpus?.length
    ? hw.gpus.map((g) => `${g.model}${g.vramMb ? ` (${g.vramMb}MB)` : ''}`).join(', ')
    : 'Standard Graphics';
  const diskStr = hw.disks?.length
    ? hw.disks
        .slice(0, 3)
        .map((d) => `${d.mount} ${d.usePercent}% of ${Math.round(d.size / 1024 ** 3)}GB`)
        .join(' | ')
    : 'Unknown';
  const ipStr = hw.network?.length
    ? hw.network.map((n) => `${n.iface}:${n.ip4}`).filter(Boolean).join(', ')
    : 'Localhost';
  const appsSample = (profile.installedApps || [])
    .slice(0, 28)
    .map((a) => a.name)
    .join(', ');
  const extSample = (profile.fileIndex?.topExtensions || [])
    .slice(0, 6)
    .map((e) => `${e.ext}(${e.count})`)
    .join(', ');

  return [
    `PC IDENTITY: ${hw.hostname} | User: ${hw.username} | OS: ${hw.os} (${hw.platform}/${hw.arch})`,
    `HARDWARE: CPU ${hw.cpu.brand} (${hw.cpu.cores} threads) | RAM: ${ramGb} GB | GPU: ${gpuStr}`,
    `STORAGE: ${diskStr}`,
    `NETWORK: ${ipStr}`,
    `INDEXED KNOWLEDGE: ${profile.fileIndex.filesCount} files & ${profile.fileIndex.directoriesCount} folders indexed across ${profile.userFolders.join(', ')}${extSample ? ` [Top types: ${extSample}]` : ''}`,
    `KNOWN APPS (${profile.installedApps.length} total): ${appsSample || 'None discovered yet'}`,
    `WORKSPACE ROOT: ${hw.workspaceRoot}`,
  ].join('\n');
}
