import express from 'express';
import {
  getAllSettings,
  updateSettings,
  getActivityLogs,
  logActivity,
  listSessions,
  createSession,
  ensureSession,
  getSessionMessages,
  listMemories,
  addMemory,
  updateMemory,
  deleteMemory,
  listReminders,
  addReminder,
  updateReminder,
  deleteReminder,
  listAutomations,
  createAutomation,
  updateAutomation,
  deleteAutomation,
  listPendingConfirmations,
  listMindThoughts,
  dismissMindThought,
  db,
} from '../../database/db.js';
import {
  getSystemTelemetry,
  checkInternetConnectivity,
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
} from '../../windows/windowsAgent.js';
import {
  getCachedPcProfile,
  scanPcKnowledge,
  searchPcFileIndex,
} from '../../windows/pcKnowledge.js';
import {
  browserSearch,
  openUrlInBrowser,
  webResearch,
  fetchWebpage,
  SEARCH_ENGINES,
} from '../../windows/browserAgent.js';
import { getStartupStatus, setWindowsStartup } from '../../windows/startup.js';
import { processJarvisMessage, resolveJarvisConfirmation } from '../../ai/jarvisEngine.js';
import { getGeminiClient, hasGeminiKey, getActiveAiProvider, resolveGeminiModel } from '../../ai/geminiClient.js';
import { synthesizeJarvisSpeech } from '../../voice/ttsService.js';
import { transcribeAudioBuffer } from '../../voice/sttService.js';
import { core } from '../../core/jarvisCore.js';
import { runAutonomousReflection } from '../../core/mindLoop.js';
import { eventBus } from '../services/eventBus.js';
import { runAutomationById } from '../services/scheduler.js';

export const apiRouter = express.Router();

function computeTimeOfDay() {
  const hour = new Date().getHours();
  if (hour < 12) return 'morning';
  if (hour < 18) return 'afternoon';
  return 'evening';
}

function renderGreeting(settings, internetOnline, aiReady) {
  const template =
    settings.startupGreetingTemplate ||
    'Good {timeOfDay}, {userTitle}. All systems nominal. J.A.R.V.I.S. Mark VII neural core is online, and {connectivityStatus}. What are our objectives today?';

  let connectivityStatus = 'global uplinks and neural cortex are fully operational';
  if (!internetOnline) {
    connectivityStatus = 'external uplinks are offline; local PC Cortex remains operational';
  } else if (!aiReady) {
    connectivityStatus = 'local PC Cortex & browser controls are active; add a cloud key in .env for deep neural synthesis';
  }

  return template
    .replaceAll('{timeOfDay}', computeTimeOfDay())
    .replaceAll('{connectivityStatus}', connectivityStatus)
    .replaceAll('{userTitle}', settings.userTitle || 'Sir');
}

apiRouter.get('/health', async (req, res) => {
  try {
    const settings = getAllSettings();
    const internet = await checkInternetConnectivity();
    const activeProvider = getActiveAiProvider();
    const aiConfigured = hasGeminiKey() || activeProvider.provider !== 'local-cognitive';
    const aiReady = Boolean(aiConfigured && (internet.online || activeProvider.provider === 'ollama'));
    const startup = await getStartupStatus();
    const pcProfile = getCachedPcProfile();

    res.json({
      ok: true,
      service: 'J.A.R.V.I.S. MK-VII',
      platform: process.platform,
      isWindows: process.platform === 'win32',
      internetOnline: internet.online,
      aiConfigured,
      aiReady,
      provider: activeProvider.provider,
      model: activeProvider.provider === 'gemini' ? resolveGeminiModel(settings.aiModel) : activeProvider.model,
      core: core.getStatus(),
      pcIndexedFiles: pcProfile.fileIndex?.filesCount || 0,
      pcInstalledApps: pcProfile.installedApps?.length || 0,
      startup,
      greeting: renderGreeting(settings, internet.online, aiReady),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// CORE STATE MACHINE & INTERRUPT CONTROL
apiRouter.get('/core/state', (req, res) => {
  res.json({ ok: true, ...core.getStatus() });
});

apiRouter.post('/core/call', (req, res) => {
  const source = String(req.body?.source || 'ui').slice(0, 40);
  res.json({ ok: true, ...core.call(source) });
});

apiRouter.post('/core/interrupt', (req, res) => {
  const reason = String(req.body?.reason || 'user').slice(0, 40);
  res.json({ ok: true, ...core.interrupt(reason), status: core.getStatus() });
});

apiRouter.post('/core/report', (req, res) => {
  try {
    const state = String(req.body?.state || '');
    const source = String(req.body?.source || 'client').slice(0, 40);
    res.json({ ok: true, ...core.reportState(state, source) });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// SERVER-SENT EVENTS LIVE TELEMETRY & COGNITIVE STREAM
apiRouter.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(`data: ${JSON.stringify({ type: 'core-state', payload: core.getStatus(), timestamp: new Date().toISOString() })}\n\n`);

  const onEvent = (evt) => {
    res.write(`data: ${JSON.stringify(evt)}\n\n`);
  };
  eventBus.on('jarvis-event', onEvent);

  const heartbeat = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    eventBus.off('jarvis-event', onEvent);
  });
});

// PC CORTEX — KNOWLEDGE MATRIX, WINDOWS, CLIPBOARD, SCREENSHOT, SHELL
apiRouter.get('/pc/profile', (req, res) => {
  res.json({ ok: true, profile: getCachedPcProfile() });
});

apiRouter.post('/pc/scan', async (req, res) => {
  try {
    const includeFiles = req.body?.includeFiles !== false;
    const result = await scanPcKnowledge({ includeFiles });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.get('/pc/files', (req, res) => {
  const q = String(req.query.q || '');
  const ext = String(req.query.ext || '');
  const limit = Number(req.query.limit || 50);
  const results = searchPcFileIndex(q, { ext, limit });
  res.json({ ok: true, results });
});

apiRouter.get('/pc/grep', async (req, res) => {
  try {
    const q = String(req.query.q || '');
    const baseDir = String(req.query.path || '.');
    const matches = await grepFileContents(q, baseDir);
    res.json({ ok: true, matches });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.get('/pc/windows', async (req, res) => {
  const result = await listOpenWindows();
  res.json(result);
});

apiRouter.post('/pc/windows/action', async (req, res) => {
  const { title, action = 'focus', confirmed } = req.body || {};
  if (action === 'close' && confirmed !== true) {
    return res.status(403).json({ ok: false, error: 'Explicit confirmation required to close windows.' });
  }
  const result = await focusOrCloseWindow(title, action);
  res.status(result.ok ? 200 : 400).json(result);
});

apiRouter.get('/pc/clipboard', async (req, res) => {
  const result = await readClipboard();
  res.json(result);
});

apiRouter.post('/pc/clipboard', async (req, res) => {
  const result = await writeClipboard(req.body?.text ?? '');
  res.status(result.ok ? 200 : 400).json(result);
});

apiRouter.post('/pc/screenshot', async (req, res) => {
  const result = await captureScreenshot();
  res.status(result.ok ? 200 : 400).json(result);
});

apiRouter.post('/pc/brightness', async (req, res) => {
  const result = await setScreenBrightness(req.body?.level);
  res.status(result.ok ? 200 : 400).json(result);
});

apiRouter.post('/pc/command', async (req, res) => {
  try {
    const { command, cwd = '.', confirmed } = req.body || {};
    if (confirmed !== true) {
      return res.status(403).json({
        ok: false,
        requiresConfirmation: true,
        error: 'Explicit confirmation required to execute system shell commands.',
      });
    }
    const result = await runSystemCommand({ command, cwd });
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// BROWSER & LIVE WEB INTELLIGENCE
apiRouter.get('/browser/engines', (req, res) => {
  res.json({
    ok: true,
    engines: Object.entries(SEARCH_ENGINES).map(([id, info]) => ({ id, name: info.name })),
  });
});

apiRouter.post('/browser/search', async (req, res) => {
  try {
    const { query, engine = '', browser = '', alsoResearch = true } = req.body || {};
    if (!query || !String(query).trim()) {
      return res.status(400).json({ ok: false, error: 'query is required.' });
    }
    const result = await browserSearch(query, { engine, browser, alsoResearch });
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/browser/open', async (req, res) => {
  try {
    const { url, browser = '' } = req.body || {};
    if (!url) return res.status(400).json({ ok: false, error: 'url is required.' });
    const result = await openUrlInBrowser(url, browser);
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/browser/research', async (req, res) => {
  try {
    const { query, maxResults = 6 } = req.body || {};
    const result = await webResearch(query, { maxResults });
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/browser/fetch', async (req, res) => {
  try {
    const result = await fetchWebpage(req.body?.url);
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// AUTONOMOUS MIND JOURNAL
apiRouter.get('/mind/thoughts', (req, res) => {
  const limit = Number(req.query.limit || 25);
  res.json({ ok: true, thoughts: listMindThoughts({ limit }) });
});

apiRouter.post('/mind/reflect', async (req, res) => {
  try {
    const result = await runAutonomousReflection({ manual: true });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.delete('/mind/thoughts/:id', (req, res) => {
  res.json({ ok: dismissMindThought(req.params.id) });
});

// SYSTEM MONITOR & CONTROL
apiRouter.get('/system/telemetry', async (req, res) => {
  try {
    const telemetry = await getSystemTelemetry();
    res.json({ ok: true, telemetry });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/system/launch', async (req, res) => {
  try {
    const { appName, args } = req.body || {};
    if (!appName) return res.status(400).json({ ok: false, error: 'appName is required.' });
    const result = await openApplication(appName, args);
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/system/volume', async (req, res) => {
  try {
    const result = await controlWindowsVolume(req.body?.level);
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/system/media', async (req, res) => {
  try {
    const result = await controlMediaPlayback(req.body?.action);
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/system/power', async (req, res) => {
  try {
    const { action, confirmed } = req.body || {};
    if (confirmed !== true) {
      return res.status(403).json({
        ok: false,
        error: 'Explicit user confirmation is required before executing power actions.',
      });
    }
    const result = await executePowerAction(action);
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/system/process/terminate', async (req, res) => {
  try {
    const { pid, confirmed } = req.body || {};
    if (confirmed !== true) {
      return res.status(403).json({
        ok: false,
        error: 'Explicit confirmation is required to terminate a system process.',
      });
    }
    const result = await terminateProcess(pid);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.get('/system/startup', async (req, res) => {
  try {
    const status = await getStartupStatus();
    res.json({ ok: true, ...status });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/system/startup', async (req, res) => {
  try {
    const result = await setWindowsStartup(Boolean(req.body?.enabled));
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// FILE EXPLORER
apiRouter.get('/files/list', async (req, res) => {
  try {
    const listing = await listDirectory(String(req.query.path || '.'));
    res.json({ ok: true, ...listing });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.get('/files/search', async (req, res) => {
  try {
    const q = String(req.query.q || '');
    const baseDir = String(req.query.path || '.');
    const results = await searchFiles(q, baseDir);
    res.json({ ok: true, results });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.get('/files/read', async (req, res) => {
  try {
    const file = await readFileContent(String(req.query.path || ''));
    res.json({ ok: true, file });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/files/folder', async (req, res) => {
  try {
    const result = await createFolder(req.body?.path);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/files/write', async (req, res) => {
  try {
    const { path: targetPath, content } = req.body || {};
    if (!targetPath) return res.status(400).json({ ok: false, error: 'path is required.' });
    const result = await writeFileContent(targetPath, content);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/files/move', async (req, res) => {
  try {
    const { sourcePath, destinationPath } = req.body || {};
    if (!sourcePath || !destinationPath) {
      return res.status(400).json({ ok: false, error: 'sourcePath and destinationPath are required.' });
    }
    const result = await moveOrRenamePath(sourcePath, destinationPath);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/files/delete', async (req, res) => {
  try {
    const { path: targetPath, confirmed } = req.body || {};
    if (confirmed !== true) {
      return res.status(403).json({
        ok: false,
        error: 'Explicit confirmation is required before deleting files.',
      });
    }
    const result = await deletePath(targetPath);
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// DEVELOPMENT STUDIO
apiRouter.get('/dev/projects', async (req, res) => {
  try {
    const projects = await inspectDevProjects();
    res.json({ ok: true, projects });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/dev/exec', async (req, res) => {
  try {
    const { binary, args, cwd, confirmed } = req.body || {};
    const bin = String(binary || '');
    const firstArg = String(args?.[0] || '');
    const isReadOnlyGit = bin === 'git' && ['status', 'log', 'diff', 'branch', 'show'].includes(firstArg);
    if (!isReadOnlyGit && confirmed !== true) {
      return res.status(403).json({
        ok: false,
        requiresConfirmation: true,
        error: `Command "${bin} ${(args || []).join(' ')}" requires explicit confirmation.`,
      });
    }
    const result = await runSafeDevCommand({ binary: bin, args: args || [], cwd: cwd || '.' });
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/dev/diagnose', async (req, res) => {
  try {
    const { code, errorText, question } = req.body || {};
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(503).json({
        ok: false,
        error: 'Gemini AI key is not configured for automated code diagnosis.',
      });
    }
    const settings = getAllSettings();
    const prompt = `Analyze the following code or error for ${settings.userTitle || 'Sir'} in clear, practical engineering terms as J.A.R.V.I.S.:\n\nQuestion: ${question || 'Diagnose and suggest fixes.'}\n\nError/Logs:\n${errorText || 'None'}\n\nCode:\n${String(code || '').slice(0, 8000)}`;
    const response = await ai.models.generateContent({
      model: resolveGeminiModel(settings.aiModel),
      contents: prompt,
    });
    logActivity({
      category: 'developer',
      action: 'Ran AI code/error diagnosis',
      tier: 'read_only',
      target: 'Development Studio',
      status: 'completed',
    });
    res.json({ ok: true, analysis: response.text || 'No diagnosis generated.' });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// CONVERSATION & AI BRAIN (via Single-Authority JarvisCore)
apiRouter.get('/chat/sessions', (req, res) => {
  const sessions = listSessions();
  res.json({ ok: true, sessions });
});

apiRouter.post('/chat/sessions', (req, res) => {
  const session = createSession(req.body?.title || 'Command Session');
  res.json({ ok: true, session });
});

apiRouter.get('/chat/messages', (req, res) => {
  const session = ensureSession(req.query.sessionId ? String(req.query.sessionId) : '');
  const messages = getSessionMessages(session.id, 100);
  const pendingConfirmations = listPendingConfirmations(session.id);
  res.json({ ok: true, session, messages, pendingConfirmations });
});

apiRouter.delete('/chat/sessions/:id', (req, res) => {
  const info = db.prepare('DELETE FROM sessions WHERE id = ?').run(req.params.id);
  res.json({ ok: info.changes > 0 });
});

apiRouter.post('/chat/send', async (req, res) => {
  try {
    const { sessionId, message } = req.body || {};
    const label = String(message || '').trim().slice(0, 60) || 'Directive';
    const result = await core.run(label, ({ signal, setPhase, trace }) =>
      processJarvisMessage({ sessionId, message, signal, setPhase, trace })
    );
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

apiRouter.post('/chat/confirm', async (req, res) => {
  try {
    const { confirmationId, approved } = req.body || {};
    if (!confirmationId || typeof approved !== 'boolean') {
      return res.status(400).json({ ok: false, error: 'confirmationId and boolean approved are required.' });
    }
    const result = await resolveJarvisConfirmation({ confirmationId, approved });
    res.json(result);
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

// VOICE TTS & NEURAL STT
apiRouter.post('/voice/tts', async (req, res) => {
  try {
    const result = await synthesizeJarvisSpeech(req.body?.text);
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, fallbackToBrowser: true, error: err.message });
  }
});

apiRouter.post('/voice/stt', async (req, res) => {
  try {
    const { audioBase64, mimeType, language } = req.body || {};
    const result = await transcribeAudioBuffer({ audioBase64, mimeType, language });
    res.status(result.ok ? 200 : 400).json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

// MEMORIES
apiRouter.get('/memories', (req, res) => {
  const memories = listMemories({
    category: String(req.query.category || ''),
    search: String(req.query.search || ''),
  });
  res.json({ ok: true, memories });
});

apiRouter.post('/memories', (req, res) => {
  const { category, content, importance, pinned } = req.body || {};
  if (!content || !String(content).trim()) {
    return res.status(400).json({ ok: false, error: 'Memory content is required.' });
  }
  const memory = addMemory({ category, content: String(content).trim(), importance, pinned });
  logActivity({
    category: 'memory',
    action: 'Added persistent memory',
    tier: 'reversible',
    target: memory.category,
    status: 'completed',
    details: memory.content,
  });
  res.json({ ok: true, memory });
});

apiRouter.patch('/memories/:id', (req, res) => {
  const updated = updateMemory(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ ok: false, error: 'Memory not found.' });
  res.json({ ok: true, memory: updated });
});

apiRouter.delete('/memories/:id', (req, res) => {
  const ok = deleteMemory(req.params.id);
  res.json({ ok });
});

// REMINDERS & TASKS
apiRouter.get('/reminders', (req, res) => {
  res.json({ ok: true, reminders: listReminders() });
});

apiRouter.post('/reminders', (req, res) => {
  const { title, dueAt, notes } = req.body || {};
  if (!title || !String(title).trim()) {
    return res.status(400).json({ ok: false, error: 'Reminder title is required.' });
  }
  const reminder = addReminder({ title: String(title).trim(), dueAt: dueAt || null, notes: notes || '' });
  res.json({ ok: true, reminder });
});

apiRouter.patch('/reminders/:id', (req, res) => {
  const updated = updateReminder(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ ok: false, error: 'Reminder not found.' });
  res.json({ ok: true, reminder: updated });
});

apiRouter.delete('/reminders/:id', (req, res) => {
  res.json({ ok: deleteReminder(req.params.id) });
});

// AUTOMATIONS
apiRouter.get('/automations', (req, res) => {
  res.json({ ok: true, automations: listAutomations() });
});

apiRouter.post('/automations', (req, res) => {
  const { name, description, trigger_type, schedule_minutes, action_type, action_payload, enabled } = req.body || {};
  if (!name || !action_type) {
    return res.status(400).json({ ok: false, error: 'name and action_type are required.' });
  }
  const automation = createAutomation({
    name,
    description: description || 'Custom JARVIS automation workflow.',
    trigger_type,
    schedule_minutes,
    action_type,
    action_payload,
    enabled,
  });
  res.json({ ok: true, automation });
});

apiRouter.patch('/automations/:id', (req, res) => {
  const updated = updateAutomation(req.params.id, req.body || {});
  if (!updated) return res.status(404).json({ ok: false, error: 'Automation not found.' });
  res.json({ ok: true, automation: updated });
});

apiRouter.post('/automations/:id/run', async (req, res) => {
  const list = listAutomations();
  const target = list.find((a) => a.id === req.params.id);
  if (!target) return res.status(404).json({ ok: false, error: 'Automation not found.' });
  const result = await runAutomationById(target);
  res.json({ ok: true, ...result });
});

apiRouter.delete('/automations/:id', (req, res) => {
  res.json({ ok: deleteAutomation(req.params.id) });
});

// ACTIVITY LOGS
apiRouter.get('/activity', (req, res) => {
  const logs = getActivityLogs({
    limit: req.query.limit || 120,
    category: String(req.query.category || ''),
    tier: String(req.query.tier || ''),
    search: String(req.query.search || ''),
  });
  res.json({ ok: true, logs });
});

// SETTINGS
apiRouter.get('/settings', (req, res) => {
  res.json({ ok: true, settings: getAllSettings() });
});

apiRouter.patch('/settings', (req, res) => {
  const updated = updateSettings(req.body || {});
  logActivity({
    category: 'settings',
    action: 'Updated J.A.R.V.I.S. configuration',
    tier: 'reversible',
    target: Object.keys(req.body || {}).join(', '),
    status: 'completed',
  });
  res.json({ ok: true, settings: updated });
});
