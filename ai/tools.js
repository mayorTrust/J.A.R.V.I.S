import { Type } from '@google/genai';
import {
  getSystemTelemetry,
  listDirectory,
  searchFiles,
  grepFileContents,
  readFileContent,
  createFolder,
  writeFileContent,
  moveOrRenamePath,
  deletePath,
  openApplication,
  listOpenWindows,
  focusOrCloseWindow,
  readClipboard,
  writeClipboard,
  captureScreenshot,
  setScreenBrightness,
  runSafeDevCommand,
  runSystemCommand,
  controlWindowsVolume,
  controlMediaPlayback,
  executePowerAction,
  terminateProcess,
  inspectDevProjects,
} from '../windows/windowsAgent.js';
import {
  getCachedPcProfile,
  scanPcKnowledge,
  searchPcFileIndex,
} from '../windows/pcKnowledge.js';
import {
  browserSearch,
  openUrlInBrowser,
  webResearch,
  fetchWebpage,
} from '../windows/browserAgent.js';
import {
  addMemory,
  addReminder,
  listReminders,
  addMindThought,
  getAllSettings,
  logActivity,
} from '../database/db.js';
import { eventBus } from '../backend/services/eventBus.js';

export const TOOL_TIERS = {
  get_system_status: 'read_only',
  get_pc_profile: 'read_only',
  scan_pc_knowledge: 'read_only',
  search_pc_index: 'read_only',
  grep_file_contents: 'read_only',
  list_installed_apps: 'read_only',
  list_open_windows: 'read_only',
  read_clipboard: 'read_only',
  web_research: 'read_only',
  fetch_webpage: 'read_only',
  list_directory: 'read_only',
  search_files: 'read_only',
  read_file: 'read_only',
  list_projects: 'read_only',
  list_reminders: 'read_only',

  browser_search: 'reversible',
  open_url: 'reversible',
  open_application: 'reversible',
  focus_window: 'reversible',
  write_clipboard: 'reversible',
  capture_screenshot: 'reversible',
  adjust_system_volume: 'reversible',
  set_screen_brightness: 'reversible',
  control_media: 'reversible',
  create_folder: 'reversible',
  create_reminder: 'reversible',
  save_memory: 'reversible',
  record_thought: 'reversible',

  write_file: 'sensitive',
  move_or_rename_file: 'sensitive',
  run_dev_command: 'sensitive',
  run_system_command: 'sensitive',
  close_window: 'sensitive',

  delete_file: 'destructive',
  terminate_process: 'destructive',
  system_power_action: 'destructive',
};

export const JARVIS_TOOL_DECLARATIONS = [
  {
    name: 'get_system_status',
    description: 'Inspect live system telemetry: CPU load, RAM usage, storage capacity, battery, internet connectivity, and top running processes.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'get_pc_profile',
    description: 'Retrieve J.A.R.V.I.S.\'s complete knowledge of this PC: hardware specs (CPU, GPU, displays, RAM, disks, network IPs), OS, user folders, file index summary, and installed applications count.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'scan_pc_knowledge',
    description: 'Run a fresh deep scan of the PC hardware, installed applications, and user file directories to update J.A.R.V.I.S.\'s knowledge index.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeFiles: { type: Type.BOOLEAN, description: 'Whether to re-index user files (default true).' },
      },
    },
  },
  {
    name: 'search_pc_index',
    description: 'Instantly search across all indexed files and folders on the entire PC (Desktop, Documents, Downloads, Projects, Workspace) by filename or extension.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Filename or path keyword to locate.' },
        ext: { type: Type.STRING, description: 'Optional file extension filter such as .pdf, .js, .docx, .png.' },
        limit: { type: Type.INTEGER, description: 'Maximum results to return (default 25).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'grep_file_contents',
    description: 'Search inside the text contents of files on the PC or workspace for a specific keyword, function name, or phrase.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Text or symbol to search for inside files.' },
        baseDir: { type: Type.STRING, description: 'Optional directory to search within (defaults to workspace ".").' },
      },
      required: ['query'],
    },
  },
  {
    name: 'list_installed_apps',
    description: 'List or filter applications and tools installed on this PC.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        filter: { type: Type.STRING, description: 'Optional keyword to filter app names.' },
      },
    },
  },
  {
    name: 'browser_search',
    description: 'Search the web in the user\'s browser (Google, YouTube, DuckDuckGo, GitHub, Wikipedia, StackOverflow, Amazon, Maps, Reddit, News) AND retrieve live search results so J.A.R.V.I.S. can summarize the findings too.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'The search query to look up.' },
        engine: {
          type: Type.STRING,
          description: 'Search engine: google, youtube, duckduckgo, bing, github, wikipedia, stackoverflow, amazon, maps, reddit, or news.',
        },
        browser: {
          type: Type.STRING,
          description: 'Optional browser override: default, chrome, edge, firefox, brave.',
        },
      },
      required: ['query'],
    },
  },
  {
    name: 'open_url',
    description: 'Open any website or URL directly in the user\'s web browser.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: 'Website URL or domain (e.g. https://github.com or youtube.com).' },
        browser: { type: Type.STRING, description: 'Optional browser: default, chrome, edge, firefox, brave.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'web_research',
    description: 'Silently search the live internet and return top titles, URLs, and snippets directly into J.A.R.V.I.S.\'s reasoning brain without necessarily opening a browser tab.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Research query to look up online.' },
        maxResults: { type: Type.INTEGER, description: 'Number of results (1-10, default 6).' },
      },
      required: ['query'],
    },
  },
  {
    name: 'fetch_webpage',
    description: 'Download and read the text content of a specific webpage URL so J.A.R.V.I.S. can analyze or summarize it.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: { type: Type.STRING, description: 'The webpage URL to fetch and read.' },
      },
      required: ['url'],
    },
  },
  {
    name: 'list_open_windows',
    description: 'List currently visible desktop application windows open on the PC.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'focus_window',
    description: 'Bring an open desktop application window to the foreground by title or process name.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Partial window title or process name to focus.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'close_window',
    description: 'Close an open desktop application window by title or process name (Sensitive: requires confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Partial window title or process name to close.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'read_clipboard',
    description: 'Read the current text stored on the PC clipboard.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'write_clipboard',
    description: 'Copy text to the PC clipboard.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING, description: 'Text to place on the clipboard.' },
      },
      required: ['text'],
    },
  },
  {
    name: 'capture_screenshot',
    description: 'Capture a screenshot of the current desktop screen and save it locally.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'list_directory',
    description: 'List files and subdirectories inside an authorized PC or workspace directory path (supports ~, Desktop, Documents, Downloads, or relative paths).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: { type: Type.STRING, description: 'Directory path (defaults to ".").' },
      },
    },
  },
  {
    name: 'search_files',
    description: 'Recursively search for files and folders matching a filename query inside a directory.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Filename or partial name to search for.' },
        baseDir: { type: Type.STRING, description: 'Directory to search within (defaults to ".").' },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_file',
    description: 'Read the text contents of a supported file on the PC or workspace.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: { type: Type.STRING, description: 'Path to the file to read.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'list_projects',
    description: 'Discover software development projects and their npm scripts in the workspace.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'list_reminders',
    description: 'Retrieve pending and completed reminders or tasks.',
    parameters: { type: Type.OBJECT, properties: {} },
  },
  {
    name: 'create_folder',
    description: 'Create a new folder inside an authorized directory.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: { type: Type.STRING, description: 'Folder path to create.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'create_reminder',
    description: 'Create a reminder or task for the user.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short title of the reminder or task.' },
        dueAt: { type: Type.STRING, description: 'Optional ISO timestamp or time description.' },
        notes: { type: Type.STRING, description: 'Optional additional context.' },
      },
      required: ['title'],
    },
  },
  {
    name: 'save_memory',
    description: 'Store a long-term user preference, fact about the user or PC, ongoing project detail, or workflow note in persistent memory.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING, description: 'Category: preference, project, workflow, or personal.' },
        content: { type: Type.STRING, description: 'Clear factual summary to remember.' },
        importance: { type: Type.INTEGER, description: 'Importance from 1 to 5.' },
      },
      required: ['content'],
    },
  },
  {
    name: 'record_thought',
    description: 'Record an autonomous cognitive insight, strategic suggestion, or system observation in J.A.R.V.I.S.\'s Mind Journal.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        kind: { type: Type.STRING, description: 'One of: insight, advisory, optimization, observation.' },
        title: { type: Type.STRING, description: 'Short 3-6 word headline.' },
        content: { type: Type.STRING, description: 'Concise autonomous insight.' },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'open_application',
    description: 'Launch a desktop application (vscode, terminal, powershell, chrome, edge, firefox, brave, explorer, notepad, calculator, spotify, discord, slack, taskmgr, settings, or any installed app name).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: { type: Type.STRING, description: 'Application name to launch.' },
        args: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Optional launch arguments.' },
      },
      required: ['appName'],
    },
  },
  {
    name: 'adjust_system_volume',
    description: 'Set Windows master system volume percentage (0 to 100).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        level: { type: Type.INTEGER, description: 'Target volume percentage (0-100).' },
      },
      required: ['level'],
    },
  },
  {
    name: 'set_screen_brightness',
    description: 'Set Windows display brightness percentage (5 to 100).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        level: { type: Type.INTEGER, description: 'Target brightness percentage (5-100).' },
      },
      required: ['level'],
    },
  },
  {
    name: 'control_media',
    description: 'Control Windows media playback (play_pause, next, previous, stop, mute).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'One of: play_pause, next, previous, stop, mute.' },
      },
      required: ['action'],
    },
  },
  {
    name: 'write_file',
    description: 'Create or overwrite a file (Sensitive operation: may require confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: { type: Type.STRING, description: 'Destination file path.' },
        content: { type: Type.STRING, description: 'File contents to write.' },
      },
      required: ['path', 'content'],
    },
  },
  {
    name: 'move_or_rename_file',
    description: 'Move or rename a file or folder (Sensitive operation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        sourcePath: { type: Type.STRING, description: 'Existing path.' },
        destinationPath: { type: Type.STRING, description: 'New path.' },
      },
      required: ['sourcePath', 'destinationPath'],
    },
  },
  {
    name: 'run_dev_command',
    description: 'Run a developer command (git, npm, node, npx, python). Read-only git queries run immediately; mutating commands require confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        binary: { type: Type.STRING, description: 'Binary: git, npm, node, npx, python3, python.' },
        args: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Command arguments.' },
        cwd: { type: Type.STRING, description: 'Optional working directory.' },
      },
      required: ['binary', 'args'],
    },
  },
  {
    name: 'run_system_command',
    description: 'Execute a PowerShell (Windows) or Bash (Linux/macOS) command for full PC control (Sensitive: always prompts for confirmation when confirmSensitive is enabled).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: { type: Type.STRING, description: 'Shell command to execute.' },
        cwd: { type: Type.STRING, description: 'Optional working directory.' },
      },
      required: ['command'],
    },
  },
  {
    name: 'delete_file',
    description: 'Delete a file or directory (Destructive: ALWAYS requires explicit user confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: { type: Type.STRING, description: 'Path to delete.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'terminate_process',
    description: 'Terminate a running process by PID (Destructive: ALWAYS requires explicit user confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pid: { type: Type.INTEGER, description: 'Process ID to terminate.' },
      },
      required: ['pid'],
    },
  },
  {
    name: 'system_power_action',
    description: 'Lock, restart, or shut down the Windows PC (Destructive: ALWAYS requires explicit user confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, description: 'One of: lock, restart, shutdown.' },
      },
      required: ['action'],
    },
  },
];

export function resolveEffectiveTier(toolName, args = {}) {
  if (toolName === 'run_dev_command') {
    const bin = String(args.binary || '').toLowerCase();
    const firstArg = String(args.args?.[0] || '').toLowerCase();
    if (bin === 'git' && ['status', 'log', 'diff', 'branch', 'show'].includes(firstArg)) {
      return 'read_only';
    }
    return 'sensitive';
  }
  return TOOL_TIERS[toolName] || 'sensitive';
}

export function requiresConfirmation(toolName, args = {}) {
  const settings = getAllSettings();
  const tier = resolveEffectiveTier(toolName, args);
  if (tier === 'destructive') return true;
  if (tier === 'sensitive') return settings.confirmSensitive !== false;
  if (tier === 'reversible') return settings.autoApproveReversible === false;
  return false;
}

export function summarizeToolCall(toolName, args = {}) {
  switch (toolName) {
    case 'browser_search':
      return `Search ${args.engine || 'Google'} in browser for "${args.query}"`;
    case 'open_url':
      return `Open URL ${args.url}`;
    case 'web_research':
      return `Research "${args.query}" on the live web`;
    case 'fetch_webpage':
      return `Read webpage ${args.url}`;
    case 'get_pc_profile':
      return 'Inspect cached PC Hardware & Knowledge Profile';
    case 'scan_pc_knowledge':
      return 'Run deep PC Knowledge Matrix scan';
    case 'search_pc_index':
      return `Search PC file index for "${args.query}"`;
    case 'grep_file_contents':
      return `Search inside file contents for "${args.query}"`;
    case 'list_installed_apps':
      return args.filter ? `Search installed apps for "${args.filter}"` : 'List installed PC applications';
    case 'list_open_windows':
      return 'Inspect active desktop windows';
    case 'focus_window':
      return `Focus window "${args.title}"`;
    case 'close_window':
      return `Close window "${args.title}"`;
    case 'read_clipboard':
      return 'Read system clipboard';
    case 'write_clipboard':
      return 'Copy text to system clipboard';
    case 'capture_screenshot':
      return 'Capture desktop screenshot';
    case 'set_screen_brightness':
      return `Set screen brightness to ${args.level}%`;
    case 'write_file':
      return `Write or update file "${args.path}"`;
    case 'move_or_rename_file':
      return `Move/rename "${args.sourcePath}" to "${args.destinationPath}"`;
    case 'run_dev_command':
      return `Execute dev command: ${args.binary} ${(args.args || []).join(' ')}`;
    case 'run_system_command':
      return `Execute system command: ${args.command}`;
    case 'delete_file':
      return `Permanently delete "${args.path}"`;
    case 'terminate_process':
      return `Terminate process PID ${args.pid}`;
    case 'system_power_action':
      return `Perform PC power action: ${args.action}`;
    case 'open_application':
      return `Launch application "${args.appName}"`;
    case 'get_system_status':
      return 'Inspect live system telemetry';
    default:
      return `Execute ${toolName}`;
  }
}

export async function executeToolCall(toolName, args = {}) {
  switch (toolName) {
    case 'get_system_status':
      return await getSystemTelemetry();
    case 'get_pc_profile': {
      const profile = getCachedPcProfile();
      return {
        ok: true,
        hardware: profile.hardware,
        userFolders: profile.userFolders,
        fileIndex: profile.fileIndex,
        installedAppsCount: profile.installedApps.length,
        installedAppsSample: profile.installedApps.slice(0, 35).map((a) => a.name),
        lastScannedAt: profile.lastScannedAt,
      };
    }
    case 'scan_pc_knowledge':
      return await scanPcKnowledge({ includeFiles: args.includeFiles !== false });
    case 'search_pc_index': {
      const results = searchPcFileIndex(args.query, { ext: args.ext || '', limit: args.limit || 25 });
      return { ok: true, count: results.length, results };
    }
    case 'grep_file_contents': {
      const matches = await grepFileContents(args.query, args.baseDir || '.');
      return { ok: true, count: matches.length, matches };
    }
    case 'list_installed_apps': {
      const profile = getCachedPcProfile();
      const needle = String(args.filter || '').trim().toLowerCase();
      const apps = needle
        ? profile.installedApps.filter((a) => a.name.toLowerCase().includes(needle))
        : profile.installedApps;
      return { ok: true, total: apps.length, apps: apps.slice(0, 60) };
    }
    case 'browser_search':
      return await browserSearch(args.query, {
        engine: args.engine || '',
        browser: args.browser || '',
        alsoResearch: true,
      });
    case 'open_url':
      return await openUrlInBrowser(args.url, args.browser || '');
    case 'web_research':
      return await webResearch(args.query, { maxResults: args.maxResults || 6 });
    case 'fetch_webpage':
      return await fetchWebpage(args.url);
    case 'list_open_windows':
      return await listOpenWindows();
    case 'focus_window':
      return await focusOrCloseWindow(args.title, 'focus');
    case 'close_window':
      return await focusOrCloseWindow(args.title, 'close');
    case 'read_clipboard':
      return await readClipboard();
    case 'write_clipboard':
      return await writeClipboard(args.text);
    case 'capture_screenshot':
      return await captureScreenshot();
    case 'set_screen_brightness':
      return await setScreenBrightness(args.level);
    case 'list_directory':
      return await listDirectory(args.path || '.');
    case 'search_files':
      return { ok: true, results: await searchFiles(args.query, args.baseDir || '.') };
    case 'read_file':
      return await readFileContent(args.path);
    case 'list_projects':
      return { ok: true, projects: await inspectDevProjects() };
    case 'list_reminders':
      return { ok: true, reminders: listReminders() };
    case 'create_folder':
      return await createFolder(args.path);
    case 'create_reminder': {
      const reminder = addReminder({ title: args.title, dueAt: args.dueAt || null, notes: args.notes || '' });
      logActivity({
        category: 'productivity',
        action: `Created reminder: ${args.title}`,
        tier: 'reversible',
        target: reminder.id,
        status: 'completed',
      });
      eventBus.broadcast('reminder-created', reminder);
      return { ok: true, reminder };
    }
    case 'save_memory': {
      const settings = getAllSettings();
      if (!settings.memoryRetention) {
        return { ok: false, error: 'Persistent memory retention is currently disabled in Settings.' };
      }
      const memory = addMemory({
        category: args.category || 'preference',
        content: args.content,
        importance: args.importance || 3,
      });
      logActivity({
        category: 'memory',
        action: 'Saved persistent memory',
        tier: 'reversible',
        target: memory.category,
        status: 'completed',
        details: memory.content,
      });
      eventBus.broadcast('memory-updated', memory);
      return { ok: true, memory };
    }
    case 'record_thought': {
      const thought = addMindThought({
        kind: args.kind || 'insight',
        title: args.title,
        content: args.content,
        priority: 3,
      });
      eventBus.broadcast('mind-thought', thought);
      return { ok: true, thought };
    }
    case 'open_application':
      return await openApplication(args.appName, args.args || []);
    case 'adjust_system_volume':
      return await controlWindowsVolume(args.level);
    case 'control_media':
      return await controlMediaPlayback(args.action);
    case 'write_file':
      return await writeFileContent(args.path, args.content);
    case 'move_or_rename_file':
      return await moveOrRenamePath(args.sourcePath, args.destinationPath);
    case 'run_dev_command':
      return await runSafeDevCommand({ binary: args.binary, args: args.args || [], cwd: args.cwd || '.' });
    case 'run_system_command':
      return await runSystemCommand({ command: args.command, cwd: args.cwd || '.' });
    case 'delete_file':
      return await deletePath(args.path);
    case 'terminate_process':
      return await terminateProcess(args.pid);
    case 'system_power_action':
      return await executePowerAction(args.action);
    default:
      return { ok: false, error: `Unknown tool: ${toolName}` };
  }
}
