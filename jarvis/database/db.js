import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'jarvis.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    tool_calls TEXT,
    pending_action_id TEXT,
    status TEXT NOT NULL DEFAULT 'complete',
    created_at TEXT NOT NULL,
    FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS memories (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    content TEXT NOT NULL,
    importance INTEGER NOT NULL DEFAULT 3,
    pinned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS reminders (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    due_at TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    notes TEXT,
    notified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS automations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    trigger_type TEXT NOT NULL,
    schedule_minutes INTEGER NOT NULL DEFAULT 60,
    action_type TEXT NOT NULL,
    action_payload TEXT,
    enabled INTEGER NOT NULL DEFAULT 0,
    last_run_at TEXT,
    last_status TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS activity_logs (
    id TEXT PRIMARY KEY,
    category TEXT NOT NULL,
    action TEXT NOT NULL,
    tier TEXT NOT NULL,
    target TEXT,
    status TEXT NOT NULL,
    details TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pending_confirmations (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    tool_name TEXT NOT NULL,
    tier TEXT NOT NULL,
    summary TEXT NOT NULL,
    args_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    resolved_at TEXT
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

export const DEFAULT_SETTINGS = {
  voiceName: '',
  voiceEngine: 'hybrid',
  speechRate: 1.0,
  speechVolume: 0.95,
  wakeWordEnabled: true,
  wakePhrases: ['hey jarvis', 'jarvis'],
  continuousMode: false,
  startupGreetingEnabled: true,
  startupGreetingTemplate:
    'Good {timeOfDay}, Sir. Welcome back. JARVIS is online. Your system is operational, and {connectivityStatus}. How may I assist you today?',
  autoLaunchOnBoot: false,
  autonomyLevel: 'supervised',
  autoApproveReversible: true,
  confirmSensitive: true,
  confirmDestructive: true,
  memoryRetention: true,
  userTitle: 'Sir',
  activeProjectPath: process.cwd(),
};

function seedDefaults() {
  const now = new Date().toISOString();
  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES (?, ?, ?)'
  );
  for (const [key, val] of Object.entries(DEFAULT_SETTINGS)) {
    insertSetting.run(key, JSON.stringify(val), now);
  }

  const sessionCount = db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count;
  if (sessionCount === 0) {
    const sessionId = crypto.randomUUID();
    db.prepare(
      'INSERT INTO sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)'
    ).run(sessionId, 'Primary Command Session', now, now);
  }

  const autoCount = db.prepare('SELECT COUNT(*) AS count FROM automations').get().count;
  if (autoCount === 0) {
    const insertAuto = db.prepare(`
      INSERT INTO automations (id, name, description, trigger_type, schedule_minutes, action_type, action_payload, enabled, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertAuto.run(
      crypto.randomUUID(),
      'System Diagnostics Sweep',
      'Periodically inspects CPU load, memory pressure, storage capacity, and internet connectivity.',
      'interval',
      30,
      'system_diagnostics',
      JSON.stringify({ thresholdCpu: 85, thresholdMemory: 88 }),
      1,
      now
    );
    insertAuto.run(
      crypto.randomUUID(),
      'Workspace Project Check',
      'Checks git repository status and flags uncommitted changes or active development scripts.',
      'manual',
      120,
      'workspace_check',
      JSON.stringify({ path: '.' }),
      0,
      now
    );
    insertAuto.run(
      crypto.randomUUID(),
      'Daily Briefing Preparation',
      'Compiles pending reminders, recent activity, and active memory items for your morning briefing.',
      'manual',
      1440,
      'daily_briefing',
      JSON.stringify({}),
      1,
      now
    );
  }
}

seedDefaults();

export function getAllSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const result = { ...DEFAULT_SETTINGS };
  for (const row of rows) {
    try {
      result[row.key] = JSON.parse(row.value);
    } catch {
      result[row.key] = row.value;
    }
  }
  return result;
}

export function updateSettings(updates) {
  const now = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO settings (key, value, updated_at)
    VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `);
  for (const [key, val] of Object.entries(updates)) {
    if (Object.prototype.hasOwnProperty.call(DEFAULT_SETTINGS, key)) {
      upsert.run(key, JSON.stringify(val), now);
    }
  }
  return getAllSettings();
}

export function logActivity({ category, action, tier = 'read_only', target = '', status = 'completed', details = '' }) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO activity_logs (id, category, action, tier, target, status, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(id, category, action, tier, target, status, typeof details === 'string' ? details : JSON.stringify(details), now);
  return { id, category, action, tier, target, status, details, created_at: now };
}

export function getActivityLogs({ limit = 100, category = '', tier = '', search = '' } = {}) {
  let sql = 'SELECT * FROM activity_logs WHERE 1=1';
  const params = [];
  if (category) {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (tier) {
    sql += ' AND tier = ?';
    params.push(tier);
  }
  if (search) {
    sql += ' AND (action LIKE ? OR target LIKE ? OR details LIKE ?)';
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern);
  }
  sql += ' ORDER BY created_at DESC LIMIT ?';
  params.push(Number(limit) || 100);
  return db.prepare(sql).all(...params);
}

export function listSessions() {
  return db.prepare('SELECT * FROM sessions ORDER BY updated_at DESC').all();
}

export function createSession(title = 'New Command Session') {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare('INSERT INTO sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)').run(
    id,
    title,
    now,
    now
  );
  return { id, title, created_at: now, updated_at: now };
}

export function ensureSession(sessionId) {
  if (sessionId) {
    const existing = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);
    if (existing) return existing;
  }
  const latest = db.prepare('SELECT * FROM sessions ORDER BY updated_at DESC LIMIT 1').get();
  if (latest) return latest;
  return createSession('Primary Command Session');
}

export function getSessionMessages(sessionId, limit = 80) {
  const rows = db
    .prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC LIMIT ?')
    .all(sessionId, limit);
  return rows.map((r) => ({
    ...r,
    tool_calls: r.tool_calls ? JSON.parse(r.tool_calls) : null,
  }));
}

export function saveMessage({ sessionId, role, content, toolCalls = null, pendingActionId = null, status = 'complete' }) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO messages (id, session_id, role, content, tool_calls, pending_action_id, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    sessionId,
    role,
    content,
    toolCalls ? JSON.stringify(toolCalls) : null,
    pendingActionId,
    status,
    now
  );
  db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(now, sessionId);
  return { id, session_id: sessionId, role, content, tool_calls: toolCalls, pending_action_id: pendingActionId, status, created_at: now };
}

export function listMemories({ category = '', search = '' } = {}) {
  let sql = 'SELECT * FROM memories WHERE 1=1';
  const params = [];
  if (category) {
    sql += ' AND category = ?';
    params.push(category);
  }
  if (search) {
    sql += ' AND content LIKE ?';
    params.push(`%${search}%`);
  }
  sql += ' ORDER BY pinned DESC, importance DESC, updated_at DESC';
  return db.prepare(sql).all(...params);
}

export function addMemory({ category = 'preference', content, importance = 3, pinned = false }) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO memories (id, category, content, importance, pinned, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, category, content, Number(importance) || 3, pinned ? 1 : 0, now, now);
  return db.prepare('SELECT * FROM memories WHERE id = ?').get(id);
}

export function updateMemory(id, updates) {
  const existing = db.prepare('SELECT * FROM memories WHERE id = ?').get(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE memories SET category = ?, content = ?, importance = ?, pinned = ?, updated_at = ? WHERE id = ?
  `).run(
    updates.category ?? existing.category,
    updates.content ?? existing.content,
    updates.importance !== undefined ? Number(updates.importance) : existing.importance,
    updates.pinned !== undefined ? (updates.pinned ? 1 : 0) : existing.pinned,
    now,
    id
  );
  return db.prepare('SELECT * FROM memories WHERE id = ?').get(id);
}

export function deleteMemory(id) {
  const info = db.prepare('DELETE FROM memories WHERE id = ?').run(id);
  return info.changes > 0;
}

export function listReminders() {
  return db.prepare('SELECT * FROM reminders ORDER BY status ASC, due_at ASC, created_at DESC').all();
}

export function addReminder({ title, dueAt = null, notes = '' }) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO reminders (id, title, due_at, status, notes, notified, created_at)
    VALUES (?, ?, ?, 'pending', ?, 0, ?)
  `).run(id, title, dueAt, notes, now);
  return db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
}

export function updateReminder(id, updates) {
  const existing = db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
  if (!existing) return null;
  db.prepare(`
    UPDATE reminders SET title = ?, due_at = ?, status = ?, notes = ?, notified = ? WHERE id = ?
  `).run(
    updates.title ?? existing.title,
    updates.due_at !== undefined ? updates.due_at : existing.due_at,
    updates.status ?? existing.status,
    updates.notes !== undefined ? updates.notes : existing.notes,
    updates.notified !== undefined ? (updates.notified ? 1 : 0) : existing.notified,
    id
  );
  return db.prepare('SELECT * FROM reminders WHERE id = ?').get(id);
}

export function deleteReminder(id) {
  return db.prepare('DELETE FROM reminders WHERE id = ?').run(id).changes > 0;
}

export function listAutomations() {
  return db.prepare('SELECT * FROM automations ORDER BY created_at DESC').all();
}

export function createAutomation({ name, description, trigger_type = 'manual', schedule_minutes = 60, action_type, action_payload = {}, enabled = true }) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO automations (id, name, description, trigger_type, schedule_minutes, action_type, action_payload, enabled, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    name,
    description,
    trigger_type,
    Number(schedule_minutes) || 60,
    action_type,
    JSON.stringify(action_payload),
    enabled ? 1 : 0,
    now
  );
  return db.prepare('SELECT * FROM automations WHERE id = ?').get(id);
}

export function updateAutomation(id, updates) {
  const existing = db.prepare('SELECT * FROM automations WHERE id = ?').get(id);
  if (!existing) return null;
  db.prepare(`
    UPDATE automations
    SET name = ?, description = ?, trigger_type = ?, schedule_minutes = ?, enabled = ?, last_run_at = ?, last_status = ?
    WHERE id = ?
  `).run(
    updates.name ?? existing.name,
    updates.description ?? existing.description,
    updates.trigger_type ?? existing.trigger_type,
    updates.schedule_minutes !== undefined ? Number(updates.schedule_minutes) : existing.schedule_minutes,
    updates.enabled !== undefined ? (updates.enabled ? 1 : 0) : existing.enabled,
    updates.last_run_at ?? existing.last_run_at,
    updates.last_status ?? existing.last_status,
    id
  );
  return db.prepare('SELECT * FROM automations WHERE id = ?').get(id);
}

export function deleteAutomation(id) {
  return db.prepare('DELETE FROM automations WHERE id = ?').run(id).changes > 0;
}

export function createPendingConfirmation({ sessionId, toolName, tier, summary, args }) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO pending_confirmations (id, session_id, tool_name, tier, summary, args_json, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, NULL)
  `).run(id, sessionId, toolName, tier, summary, JSON.stringify(args), now);
  return {
    id,
    session_id: sessionId,
    tool_name: toolName,
    tier,
    summary,
    args,
    status: 'pending',
    created_at: now,
  };
}

export function getPendingConfirmation(id) {
  const row = db.prepare('SELECT * FROM pending_confirmations WHERE id = ?').get(id);
  if (!row) return null;
  return {
    ...row,
    args: JSON.parse(row.args_json),
  };
}

export function listPendingConfirmations(sessionId = '') {
  const rows = sessionId
    ? db.prepare("SELECT * FROM pending_confirmations WHERE session_id = ? AND status = 'pending' ORDER BY created_at DESC").all(sessionId)
    : db.prepare("SELECT * FROM pending_confirmations WHERE status = 'pending' ORDER BY created_at DESC").all();
  return rows.map((r) => ({ ...r, args: JSON.parse(r.args_json) }));
}

export function resolvePendingConfirmation(id, status) {
  const now = new Date().toISOString();
  db.prepare('UPDATE pending_confirmations SET status = ?, resolved_at = ? WHERE id = ?').run(status, now, id);
  return getPendingConfirmation(id);
}

export { db };
