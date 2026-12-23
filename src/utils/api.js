async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
  if (!res.ok && data.ok === undefined) {
    data.ok = false;
  }
  return data;
}

export const api = {
  getHealth: () => request('/api/health'),

  // Core State Machine
  getCoreState: () => request('/api/core/state'),
  callCore: (source = 'ui') =>
    request('/api/core/call', { method: 'POST', body: JSON.stringify({ source }) }),
  interruptCore: (reason = 'user') =>
    request('/api/core/interrupt', { method: 'POST', body: JSON.stringify({ reason }) }),
  reportCoreState: (state, source = 'ui') =>
    request('/api/core/report', { method: 'POST', body: JSON.stringify({ state, source }) }),

  // PC Cortex & Knowledge Matrix
  getPcProfile: () => request('/api/pc/profile'),
  scanPcKnowledge: (includeFiles = true) =>
    request('/api/pc/scan', { method: 'POST', body: JSON.stringify({ includeFiles }) }),
  searchPcFiles: (q = '', ext = '', limit = 50) =>
    request(
      `/api/pc/files?q=${encodeURIComponent(q)}&ext=${encodeURIComponent(ext)}&limit=${limit}`
    ),
  grepPcFiles: (q, path = '.') =>
    request(`/api/pc/grep?q=${encodeURIComponent(q)}&path=${encodeURIComponent(path)}`),
  listWindows: () => request('/api/pc/windows'),
  windowAction: (title, action = 'focus', confirmed = false) =>
    request('/api/pc/windows/action', {
      method: 'POST',
      body: JSON.stringify({ title, action, confirmed }),
    }),
  readClipboard: () => request('/api/pc/clipboard'),
  writeClipboard: (text) =>
    request('/api/pc/clipboard', { method: 'POST', body: JSON.stringify({ text }) }),
  captureScreenshot: () => request('/api/pc/screenshot', { method: 'POST' }),
  setBrightness: (level) =>
    request('/api/pc/brightness', { method: 'POST', body: JSON.stringify({ level }) }),
  runSystemCommand: (command, cwd = '.', confirmed = false) =>
    request('/api/pc/command', {
      method: 'POST',
      body: JSON.stringify({ command, cwd, confirmed }),
    }),

  // Browser & Live Web Intelligence
  browserSearch: (query, { engine = 'google', browser = '', alsoResearch = true } = {}) =>
    request('/api/browser/search', {
      method: 'POST',
      body: JSON.stringify({ query, engine, browser, alsoResearch }),
    }),
  openUrl: (url, browser = '') =>
    request('/api/browser/open', { method: 'POST', body: JSON.stringify({ url, browser }) }),
  webResearch: (query, maxResults = 6) =>
    request('/api/browser/research', {
      method: 'POST',
      body: JSON.stringify({ query, maxResults }),
    }),
  fetchWebpage: (url) =>
    request('/api/browser/fetch', { method: 'POST', body: JSON.stringify({ url }) }),

  // Autonomous Mind
  listThoughts: (limit = 25) => request(`/api/mind/thoughts?limit=${limit}`),
  triggerReflection: () => request('/api/mind/reflect', { method: 'POST' }),
  dismissThought: (id) => request(`/api/mind/thoughts/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // System Telemetry & Control
  getTelemetry: () => request('/api/system/telemetry'),
  launchApp: (appName, args = []) =>
    request('/api/system/launch', { method: 'POST', body: JSON.stringify({ appName, args }) }),
  setVolume: (level) =>
    request('/api/system/volume', { method: 'POST', body: JSON.stringify({ level }) }),
  controlMedia: (action) =>
    request('/api/system/media', { method: 'POST', body: JSON.stringify({ action }) }),
  powerAction: (action, confirmed) =>
    request('/api/system/power', { method: 'POST', body: JSON.stringify({ action, confirmed }) }),
  terminateProcess: (pid, confirmed) =>
    request('/api/system/process/terminate', {
      method: 'POST',
      body: JSON.stringify({ pid, confirmed }),
    }),
  getStartupStatus: () => request('/api/system/startup'),
  setStartup: (enabled) =>
    request('/api/system/startup', { method: 'POST', body: JSON.stringify({ enabled }) }),

  // File Explorer
  listFiles: (path = '.') => request(`/api/files/list?path=${encodeURIComponent(path)}`),
  searchFiles: (q, path = '.') =>
    request(`/api/files/search?q=${encodeURIComponent(q)}&path=${encodeURIComponent(path)}`),
  readFile: (path) => request(`/api/files/read?path=${encodeURIComponent(path)}`),
  createFolder: (path) =>
    request('/api/files/folder', { method: 'POST', body: JSON.stringify({ path }) }),
  writeFile: (path, content) =>
    request('/api/files/write', { method: 'POST', body: JSON.stringify({ path, content }) }),
  moveFile: (sourcePath, destinationPath) =>
    request('/api/files/move', {
      method: 'POST',
      body: JSON.stringify({ sourcePath, destinationPath }),
    }),
  deleteFile: (path, confirmed) =>
    request('/api/files/delete', { method: 'POST', body: JSON.stringify({ path, confirmed }) }),

  // Development Studio
  listProjects: () => request('/api/dev/projects'),
  execDevCommand: (binary, args, cwd = '.', confirmed = false) =>
    request('/api/dev/exec', {
      method: 'POST',
      body: JSON.stringify({ binary, args, cwd, confirmed }),
    }),
  diagnoseCode: (payload) =>
    request('/api/dev/diagnose', { method: 'POST', body: JSON.stringify(payload) }),

  // Chat & Neural Brain
  listSessions: () => request('/api/chat/sessions'),
  createSession: (title) =>
    request('/api/chat/sessions', { method: 'POST', body: JSON.stringify({ title }) }),
  deleteSession: (id) => request(`/api/chat/sessions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  getMessages: (sessionId = '') =>
    request(`/api/chat/messages${sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : ''}`),
  sendMessage: (sessionId, message) =>
    request('/api/chat/send', { method: 'POST', body: JSON.stringify({ sessionId, message }) }),
  confirmAction: (confirmationId, approved) =>
    request('/api/chat/confirm', {
      method: 'POST',
      body: JSON.stringify({ confirmationId, approved }),
    }),

  synthesizeTts: (text) =>
    request('/api/voice/tts', { method: 'POST', body: JSON.stringify({ text }) }),
  transcribeStt: (audioBase64, mimeType = 'audio/webm', language = '') =>
    request('/api/voice/stt', {
      method: 'POST',
      body: JSON.stringify({ audioBase64, mimeType, language }),
    }),

  listMemories: (category = '', search = '') =>
    request(
      `/api/memories?category=${encodeURIComponent(category)}&search=${encodeURIComponent(search)}`
    ),
  addMemory: (payload) =>
    request('/api/memories', { method: 'POST', body: JSON.stringify(payload) }),
  updateMemory: (id, payload) =>
    request(`/api/memories/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteMemory: (id) => request(`/api/memories/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listReminders: () => request('/api/reminders'),
  addReminder: (payload) =>
    request('/api/reminders', { method: 'POST', body: JSON.stringify(payload) }),
  updateReminder: (id, payload) =>
    request(`/api/reminders/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteReminder: (id) => request(`/api/reminders/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  listAutomations: () => request('/api/automations'),
  createAutomation: (payload) =>
    request('/api/automations', { method: 'POST', body: JSON.stringify(payload) }),
  updateAutomation: (id, payload) =>
    request(`/api/automations/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  runAutomation: (id) =>
    request(`/api/automations/${encodeURIComponent(id)}/run`, { method: 'POST' }),
  deleteAutomation: (id) => request(`/api/automations/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getActivity: ({ limit = 120, category = '', tier = '', search = '' } = {}) =>
    request(
      `/api/activity?limit=${limit}&category=${encodeURIComponent(category)}&tier=${encodeURIComponent(tier)}&search=${encodeURIComponent(search)}`
    ),

  getSettings: () => request('/api/settings'),
  updateSettings: (payload) =>
    request('/api/settings', { method: 'PATCH', body: JSON.stringify(payload) }),
};

export function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** idx).toFixed(idx >= 2 ? 1 : 0)} ${units[idx]}`;
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}
