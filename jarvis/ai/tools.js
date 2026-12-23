import { Type } from '@google/genai';
import {
  getSystemTelemetry,
  listDirectory,
  searchFiles,
  readFileContent,
  createFolder,
  writeFileContent,
  moveOrRenamePath,
  deletePath,
  openApplication,
  runSafeDevCommand,
  controlWindowsVolume,
  controlMediaPlayback,
  executePowerAction,
  inspectDevProjects,
} from '../windows/windowsAgent.js';
import {
  addMemory,
  addReminder,
  listReminders,
  getAllSettings,
  logActivity,
} from '../database/db.js';
import { eventBus } from '../backend/services/eventBus.js';

export const TOOL_TIERS = {
  get_system_status: 'read_only',
  list_directory: 'read_only',
  search_files: 'read_only',
  read_file: 'read_only',
  list_projects: 'read_only',
  list_reminders: 'read_only',
  create_folder: 'reversible',
  create_reminder: 'reversible',
  save_memory: 'reversible',
  open_application: 'reversible',
  adjust_system_volume: 'reversible',
  control_media: 'reversible',
  write_file: 'sensitive',
  move_or_rename_file: 'sensitive',
  run_dev_command: 'sensitive',
  delete_file: 'destructive',
  system_power_action: 'destructive',
};

export const JARVIS_TOOL_DECLARATIONS = [
  {
    name: 'get_system_status',
    description: 'Inspect live system telemetry including CPU load, RAM usage, storage capacity, battery, network connectivity, and top running processes.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'list_directory',
    description: 'List files and subdirectories inside an authorized directory path.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: { type: Type.STRING, description: 'Relative or authorized directory path (defaults to ".")' },
      },
    },
  },
  {
    name: 'search_files',
    description: 'Search for files and folders matching a filename query inside the authorized workspace.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING, description: 'Filename or partial name to search for.' },
        baseDir: { type: Type.STRING, description: 'Optional directory to search within (defaults to ".")' },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_file',
    description: 'Read the text contents of a supported file in the workspace.',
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
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'list_reminders',
    description: 'Retrieve pending and completed reminders or tasks.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'create_folder',
    description: 'Create a new folder inside the authorized workspace.',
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
    description: 'Create a reminder or task for Sir.',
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
    description: 'Store an approved long-term user preference, ongoing project fact, or personal note in persistent memory.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING, description: 'Category such as preference, project, workflow, or personal.' },
        content: { type: Type.STRING, description: 'Clear factual summary to remember.' },
        importance: { type: Type.INTEGER, description: 'Importance from 1 to 5.' },
      },
      required: ['content'],
    },
  },
  {
    name: 'open_application',
    description: 'Launch an authorized desktop application (vscode, terminal, powershell, chrome, edge, browser, explorer, notepad, calculator).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        appName: { type: Type.STRING, description: 'Application name from the allowlist.' },
        args: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Optional launch arguments such as project path.' },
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
    description: 'Create or overwrite a file in the workspace (Sensitive operation: may require user confirmation).',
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
    description: 'Move or rename a file or folder (Sensitive operation: may require user confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        sourcePath: { type: Type.STRING, description: 'Existing file or folder path.' },
        destinationPath: { type: Type.STRING, description: 'New file or folder path.' },
      },
      required: ['sourcePath', 'destinationPath'],
    },
  },
  {
    name: 'run_dev_command',
    description: 'Run an authorized developer command (git, npm, node, npx) in the workspace. Read-only git queries execute immediately; mutating commands require confirmation.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        binary: { type: Type.STRING, description: 'Allowed binary: git, npm, node, npx.' },
        args: { type: Type.ARRAY, items: { type: Type.STRING }, description: 'Command arguments array.' },
        cwd: { type: Type.STRING, description: 'Optional working directory.' },
      },
      required: ['binary', 'args'],
    },
  },
  {
    name: 'delete_file',
    description: 'Delete a file or directory (Destructive operation: ALWAYS requires explicit user confirmation).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        path: { type: Type.STRING, description: 'Path to delete.' },
      },
      required: ['path'],
    },
  },
  {
    name: 'system_power_action',
    description: 'Lock, restart, or shut down the Windows PC (Destructive/High-impact: ALWAYS requires explicit user confirmation).',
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
    case 'write_file':
      return `Write or update file "${args.path}"`;
    case 'move_or_rename_file':
      return `Move/rename "${args.sourcePath}" to "${args.destinationPath}"`;
    case 'run_dev_command':
      return `Execute command: ${args.binary} ${(args.args || []).join(' ')}`;
    case 'delete_file':
      return `Permanently delete "${args.path}"`;
    case 'system_power_action':
      return `Perform Windows power action: ${args.action}`;
    case 'open_application':
      return `Launch application "${args.appName}"`;
    default:
      return `Execute ${toolName}`;
  }
}

export async function executeToolCall(toolName, args = {}) {
  switch (toolName) {
    case 'get_system_status':
      return await getSystemTelemetry();
    case 'list_directory':
      return await listDirectory(args.path || '.');
    case 'search_files':
      return { results: await searchFiles(args.query, args.baseDir || '.') };
    case 'read_file':
      return await readFileContent(args.path);
    case 'list_projects':
      return { projects: await inspectDevProjects() };
    case 'list_reminders':
      return { reminders: listReminders() };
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
    case 'delete_file':
      return await deletePath(args.path);
    case 'system_power_action':
      return await executePowerAction(args.action);
    default:
      return { ok: false, error: `Unknown tool: ${toolName}` };
  }
}
