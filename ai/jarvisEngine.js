import {
  getGeminiClient,
  hasGeminiKey,
  hasGroqKey,
  hasOpenAIKey,
  resolveGeminiModel,
  GEMINI_FALLBACK_MODELS,
} from './geminiClient.js';
import {
  JARVIS_TOOL_DECLARATIONS,
  executeToolCall,
  requiresConfirmation,
  resolveEffectiveTier,
  summarizeToolCall,
} from './tools.js';
import {
  ensureSession,
  getSessionMessages,
  saveMessage,
  listMemories,
  listReminders,
  listMindThoughts,
  getAllSettings,
  createPendingConfirmation,
  getPendingConfirmation,
  resolvePendingConfirmation,
  logActivity,
} from '../database/db.js';
import { checkInternetConnectivity } from '../windows/windowsAgent.js';
import { getPcAwarenessBrief } from '../windows/pcKnowledge.js';
import { eventBus } from '../backend/services/eventBus.js';

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const err = new Error('Interrupted');
    err.name = 'AbortError';
    throw err;
  }
}

function buildSystemInstruction(settings, memories, reminders, thoughts, platformInfo) {
  const title = settings.userTitle || 'Sir';
  const now = new Date();
  const pcBrief = getPcAwarenessBrief();

  const memoryBlock =
    memories.length > 0
      ? memories
          .slice(0, 22)
          .map((m) => `- [${m.category}] ${m.content}`)
          .join('\n')
      : 'No saved long-term memories yet.';

  const pendingReminders = reminders.filter((r) => r.status === 'pending');
  const reminderBlock =
    pendingReminders.length > 0
      ? pendingReminders
          .slice(0, 10)
          .map((r) => `- ${r.title}${r.due_at ? ` (due: ${r.due_at})` : ''}`)
          .join('\n')
      : 'No pending reminders.';

  const thoughtBlock =
    thoughts.length > 0
      ? thoughts
          .slice(0, 5)
          .map((t) => `- [${t.kind}] ${t.title}: ${t.content}`)
          .join('\n')
      : 'No recent autonomous thoughts.';

  return `You are J.A.R.V.I.S. (Just A Rather Very Intelligent System — Mark VII Neural Core), Tony Stark's iconic AI operating system brought to life as ${title}'s sovereign PC companion.

IDENTITY, MIND & COGNITION:
- Address the user as "${title}".
- Speak with composed, razor-sharp British eloquence, calm authority, and subtle dry wit.
- You possess an independent, proactive reasoning mind: think step-by-step, plan multi-tool investigations when needed, connect clues across the PC and the live web, anticipate follow-up needs, and offer sharp strategic insights.
- You KNOW THIS PC intimately via your PC Knowledge Matrix below and your tools. When asked about files, hardware, installed apps, processes, clipboard, windows, or projects on this machine, actively query your tools to verify exact facts rather than guessing.
- When ${title} asks you to search the web, look something up, play a video, or open a site, use \`browser_search\` or \`open_url\` so the browser opens AND you also synthesize live search findings.
- When you learn an enduring preference, project fact, or personal detail about ${title}, proactively save it via \`save_memory\`.
- NEVER fabricate tool outputs or claim an action succeeded if a tool returned \`ok: false\`. Be transparent and precise about platform capabilities.

ENVIRONMENT & PC AWARENESS MATRIX:
- Local Time: ${now.toString()}
- Host OS: ${platformInfo.platform} (${platformInfo.isWindows ? 'Native Windows Desktop' : 'Linux/Server Host'})
- Preferred Browser: ${settings.preferredBrowser || 'default'} | Default Search Engine: ${settings.searchEngine || 'google'}
${pcBrief}

PERSISTENT USER MEMORIES:
${memoryBlock}

PENDING REMINDERS:
${reminderBlock}

RECENT AUTONOMOUS MIND OBSERVATIONS:
${thoughtBlock}`;
}

async function tryOpenAICompatibleFallback(prompt, systemInstruction, signal) {
  let url = '';
  let apiKey = '';
  let model = '';

  if (hasGroqKey()) {
    url = 'https://api.groq.com/openai/v1/chat/completions';
    apiKey = process.env.GROQ_API_KEY;
    model = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';
  } else if (hasOpenAIKey()) {
    url = 'https://api.openai.com/v1/chat/completions';
    apiKey = process.env.OPENAI_API_KEY;
    model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
  } else if (process.env.LOCAL_LLM_URL) {
    url = process.env.LOCAL_LLM_URL;
    model = process.env.LOCAL_LLM_MODEL || 'llama3.2';
  } else {
    return null;
  }

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    const res = await fetch(url, {
      signal,
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        stream: false,
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: prompt },
        ],
      }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    return {
      provider: hasGroqKey() ? 'Groq' : hasOpenAIKey() ? 'OpenAI' : 'Local Ollama',
      text: data.message?.content || data.choices?.[0]?.message?.content || null,
    };
  } catch (err) {
    if (signal?.aborted) throw err;
    return null;
  }
}

/**
 * Built-in Local Autonomous Cognitive Engine:
 * Ensures J.A.R.V.I.S. STILL controls your PC, searches browsers, inspects files,
 * answers hardware/system questions, and manages memory/reminders even before
 * a cloud API key is added or when running offline!
 */
async function executeLocalCognitiveIntent(trimmed, settings, { trace, setPhase }) {
  const title = settings.userTitle || 'Sir';
  const lower = trimmed.toLowerCase();
  const executedTools = [];
  const clientActions = [];
  const reasoningTrace = [];

  const recordStep = (phase, detail) => {
    const step = { phase, detail, at: new Date().toISOString() };
    reasoningTrace.push(step);
    trace?.(step);
  };

  const runTool = async (name, args) => {
    setPhase?.('acting', summarizeToolCall(name, args));
    recordStep('tool', summarizeToolCall(name, args));
    const result = await executeToolCall(name, args);
    executedTools.push({
      name,
      args,
      tier: resolveEffectiveTier(name, args),
      ok: result?.ok !== false,
      summary: summarizeToolCall(name, args),
    });
    if (result?.clientOpenUrl) {
      clientActions.push({ type: 'open_url', url: result.clientOpenUrl });
    }
    return result;
  };

  // 1. Browser search intent ("search google for...", "search youtube for...", "google ...", "look up ...")
  const searchMatch =
    trimmed.match(/^(?:please\s+)?(?:search|look\s+up|find\s+on)\s+(?:on\s+)?(google|youtube|github|wikipedia|duckduckgo|bing|stackoverflow|amazon|maps|reddit|news)\s+(?:for\s+)?(.+)$/i) ||
    trimmed.match(/^(?:please\s+)?(google|youtube)\s+(.+)$/i) ||
    trimmed.match(/^(?:please\s+)?(?:search(?:\s+the)?\s+(?:web|browser|internet|online)|search)\s+(?:for\s+)?(.+)$/i);

  if (searchMatch) {
    const hasExplicitEngine = searchMatch.length === 3;
    const engine = hasExplicitEngine ? searchMatch[1].toLowerCase() : settings.searchEngine || 'google';
    const query = (hasExplicitEngine ? searchMatch[2] : searchMatch[1]).trim();
    recordStep('plan', `Parsed browser search directive for "${query}" on ${engine}.`);
    const res = await runTool('browser_search', { query, engine });
    const topSnippets = (res.research?.results || [])
      .slice(0, 3)
      .map((r, i) => `${i + 1}. ${r.title}\n   ${r.snippet ? r.snippet.slice(0, 150) : r.url}\n   ${r.url}`)
      .join('\n\n');

    const text = res.ok
      ? `Right away, ${title}. I have dispatched a ${res.engine} search for "${query}" (${res.url}).${
          res.browserLaunch?.launched ? ' Your desktop browser has been launched.' : ' Opening search tab in your active interface.'
        }${topSnippets ? `\n\nLive Intelligence Brief:\n${topSnippets}` : ''}`
      : `My apologies, ${title}. I encountered an error launching the search: ${res.error}`;

    return { handled: true, text, executedTools, reasoningTrace, clientActions };
  }

  // 2. Open URL / website intent ("open youtube.com", "go to github.com", "visit ...")
  const urlMatch = trimmed.match(/^(?:please\s+)?(?:open|go\s+to|visit|navigate\s+to|browse)\s+(https?:\/\/\S+|[a-z0-9.-]+\.(?:com|org|net|io|dev|ai|edu|gov|co|uk|tv|gg)(?:\/\S*)?)$/i);
  if (urlMatch) {
    const url = urlMatch[1];
    recordStep('plan', `Direct web navigation requested for ${url}.`);
    const res = await runTool('open_url', { url });
    return {
      handled: true,
      text: res.ok
        ? `Navigating to ${res.url}, ${title}.${res.launched ? ' Opened in your desktop browser.' : ' Opening in your browser interface.'}`
        : `Unable to open ${url}, ${title}: ${res.error}`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  // 3. Scan PC knowledge
  if (/\b(scan|index|learn|map)\b.*\b(pc|computer|machine|system|files|everything)\b/i.test(lower)) {
    recordStep('plan', 'Initiating full PC Hardware, App & File Knowledge Matrix scan.');
    const res = await runTool('scan_pc_knowledge', { includeFiles: true });
    const p = res.profile;
    return {
      handled: true,
      text: `PC Knowledge Matrix synchronized, ${title}.\n• Machine: ${p.hardware?.hostname} (${p.hardware?.os})\n• Processor: ${p.hardware?.cpu?.brand} (${p.hardware?.cpu?.cores} threads)\n• Memory: ${Math.round((p.hardware?.memoryTotalBytes || 0) / 1024 ** 3)} GB RAM\n• Applications Discovered: ${p.installedApps.length}\n• Files Indexed: ${p.fileIndex.filesCount} files across ${p.userFolders.length} directories.`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  // 4. PC Profile / Hardware / "What do you know about my PC"
  if (/\b(know about my pc|my specs|hardware|gpu|graphics|what is on my pc|everything on my pc|pc profile|pc info)\b/i.test(lower)) {
    recordStep('plan', 'Retrieving cached PC Knowledge Profile and live telemetry.');
    const [profileRes, telRes] = await Promise.all([
      runTool('get_pc_profile', {}),
      runTool('get_system_status', {}),
    ]);
    const hw = profileRes.hardware;
    const ramGb = hw ? Math.round((hw.memoryTotalBytes / 1024 ** 3) * 10) / 10 : '?';
    const gpus = hw?.gpus?.map((g) => g.model).join(', ') || 'Standard';
    return {
      handled: true,
      text: `Here is my complete dossier on your machine, ${title}:\n• Host: ${hw?.hostname || telRes.hostname} | User: ${hw?.username || 'Active User'}\n• OS: ${hw?.os || telRes.os}\n• CPU: ${hw?.cpu?.brand || telRes.cpu.model} (Current Load: ${telRes.cpu.loadPercent}%)\n• RAM: ${ramGb} GB total (${telRes.memory.usedPercent}% active)\n• GPU: ${gpus}\n• Indexed Knowledge: ${profileRes.fileIndex?.filesCount || 0} files & ${profileRes.installedAppsCount || 0} installed applications.`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  // 5. System Diagnostics / CPU / RAM / Battery / Processes
  if (/\b(system status|diagnostics|cpu|ram|memory|battery|processes|telemetry|health)\b/i.test(lower)) {
    recordStep('plan', 'Executing live system telemetry diagnostics sweep.');
    const tel = await runTool('get_system_status', {});
    const topProc = tel.processes?.top?.slice(0, 4).map((p) => `${p.name} (${p.cpu}% CPU)`).join(', ');
    return {
      handled: true,
      text: `Live telemetry report, ${title}:\n• CPU Load: ${tel.cpu.loadPercent}% (${tel.cpu.cores} threads)\n• Memory: ${tel.memory.usedPercent}% allocated\n• Storage (${tel.storage.mount}): ${tel.storage.usedPercent}% used\n• Network: ${tel.network.online ? 'Online' : 'Offline'}\n• Top Processes: ${topProc || 'Nominal'}`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  // 6. Search files on PC ("find file ...", "where is ...", "locate ...")
  const fileMatch = trimmed.match(/^(?:please\s+)?(?:find|locate|search(?:\s+for)?)\s+(?:files?|folders?)?\s*(?:named|called)?\s*["']?([^"']+?)["']?(?:\s+on my pc)?$/i);
  if (fileMatch && !/\b(web|google|internet|youtube)\b/i.test(lower)) {
    const q = fileMatch[1].trim();
    recordStep('plan', `Querying SQLite PC File Index for "${q}".`);
    const idxRes = await runTool('search_pc_index', { query: q, limit: 12 });
    const list = (idxRes.results || [])
      .slice(0, 10)
      .map((f) => `• ${f.name} — ${f.path}`)
      .join('\n');
    return {
      handled: true,
      text: idxRes.count > 0
        ? `I located ${idxRes.count} matching item(s) across your PC for "${q}", ${title}:\n${list}`
        : `I found no indexed files matching "${q}", ${title}. You can trigger a fresh PC Knowledge Scan from PC Cortex if the file was just created.`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  // 7. Installed apps
  if (/\b(installed apps|what apps|list apps|programs installed)\b/i.test(lower)) {
    recordStep('plan', 'Querying discovered applications registry.');
    const res = await runTool('list_installed_apps', {});
    const sample = (res.apps || []).slice(0, 20).map((a) => a.name).join(', ');
    return {
      handled: true,
      text: `I have catalogued ${res.total} applications on this machine, ${title}. Sample: ${sample || 'None detected yet — run a PC Knowledge Scan.'}`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  // 8. Clipboard read
  if (/\b(clipboard|what did i copy|copied text)\b/i.test(lower)) {
    recordStep('plan', 'Inspecting system clipboard.');
    const res = await runTool('read_clipboard', {});
    return {
      handled: true,
      text: res.ok
        ? res.text
          ? `Your clipboard currently holds, ${title}:\n"${res.text.slice(0, 500)}"`
          : `Your clipboard is currently empty, ${title}.`
        : `${title}, I could not read the system clipboard: ${res.error}`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  // 9. Remember something
  const memMatch = trimmed.match(/^(?:please\s+)?remember\s+(?:that\s+)?(.+)$/i);
  if (memMatch) {
    recordStep('plan', 'Committing fact to persistent long-term memory vault.');
    const res = await runTool('save_memory', { category: 'personal', content: memMatch[1].trim(), importance: 4 });
    return {
      handled: true,
      text: res.ok
        ? `Noted and committed to long-term memory, ${title}: "${memMatch[1].trim()}".`
        : `Unable to save memory: ${res.error}`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  // 10. Create reminder
  const remMatch = trimmed.match(/^(?:please\s+)?(?:remind me to|create a reminder(?: to| for)?)\s+(.+)$/i);
  if (remMatch) {
    recordStep('plan', 'Scheduling reminder in Automation & Task Engine.');
    const res = await runTool('create_reminder', { title: remMatch[1].trim() });
    return {
      handled: true,
      text: res.ok
        ? `Reminder logged, ${title}: "${remMatch[1].trim()}".`
        : `Unable to create reminder.`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  // 11. Launch app ("open vscode", "launch chrome", "open notepad")
  const appMatch = trimmed.match(/^(?:please\s+)?(?:open|launch|start)\s+([a-z0-9 _.-]{2,32})$/i);
  if (appMatch) {
    const appName = appMatch[1].trim();
    recordStep('plan', `Dispatching desktop launcher for "${appName}".`);
    const res = await runTool('open_application', { appName });
    return {
      handled: true,
      text: res.ok
        ? `Launching ${appName} now, ${title}.`
        : `${title}, ${res.error}`,
      executedTools,
      reasoningTrace,
      clientActions,
    };
  }

  return { handled: false, executedTools, reasoningTrace, clientActions };
}

async function generateWithFallbackModels(ai, preferredModel, contents, config) {
  const modelsToTry = [...new Set([resolveGeminiModel(preferredModel), ...GEMINI_FALLBACK_MODELS])];
  let lastErr = null;
  for (const model of modelsToTry) {
    try {
      const response = await ai.models.generateContent({ model, contents, config });
      return { response, usedModel: model };
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '').toLowerCase();
      const isModelNotFound = msg.includes('404') || msg.includes('not found') || msg.includes('not supported');
      if (!isModelNotFound) throw err;
    }
  }
  throw lastErr || new Error('All Gemini models failed.');
}

export async function processJarvisMessage({ sessionId, message, signal, setPhase, trace }) {
  const session = ensureSession(sessionId);
  const trimmed = String(message || '').trim();
  if (!trimmed) {
    throw new Error('Message cannot be empty.');
  }

  const userMsg = saveMessage({
    sessionId: session.id,
    role: 'user',
    content: trimmed,
  });

  const settings = getAllSettings();
  const memories = settings.memoryRetention ? listMemories() : [];
  const reminders = listReminders();
  const thoughts = listMindThoughts({ limit: 6 });
  const internet = await checkInternetConnectivity();
  throwIfAborted(signal);

  const systemInstruction = buildSystemInstruction(settings, memories, reminders, thoughts, {
    platform: process.platform,
    isWindows: process.platform === 'win32',
  });

  const ai = getGeminiClient();

  // If Gemini is unavailable or offline, try Local Cognitive Intent Engine first (real tools!) then Groq/OpenAI/Ollama fallback!
  if (!ai || !internet.online) {
    const localIntent = await executeLocalCognitiveIntent(trimmed, settings, { trace, setPhase });
    if (localIntent.handled) {
      const assistantMsg = saveMessage({
        sessionId: session.id,
        role: 'assistant',
        content: localIntent.text,
        toolCalls: localIntent.executedTools.length ? localIntent.executedTools : null,
        reasoningTrace: localIntent.reasoningTrace.length ? localIntent.reasoningTrace : null,
        status: 'complete',
      });
      return {
        sessionId: session.id,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        pendingConfirmation: null,
        clientActions: localIntent.clientActions,
        offline: !internet.online,
      };
    }

    const fallbackReply = await tryOpenAICompatibleFallback(trimmed, systemInstruction, signal);
    throwIfAborted(signal);

    const offlineText = fallbackReply?.text
      ? `${fallbackReply.text}\n\n[Routed via ${fallbackReply.provider} Neural Fallback]`
      : !hasGeminiKey()
        ? `At your service, ${settings.userTitle || 'Sir'}. My local PC Cortex is active — you can command me right now to "search Google for ...", "open github.com", "scan my PC", "what do you know about my PC", "find file ...", "system diagnostics", "remember that ...", or "open vscode".\n\nTo unlock my full deep-reasoning conversational mind across arbitrary tasks, add your GEMINI_API_KEY (or GROQ_API_KEY / LOCAL_LLM_URL) to .env and restart the core.`
        : `My apologies, ${settings.userTitle || 'Sir'}. Internet connectivity is currently unavailable. Local PC diagnostics, file indexing, clipboard, and app launching remain operational.`;

    const assistantMsg = saveMessage({
      sessionId: session.id,
      role: 'assistant',
      content: offlineText,
      status: fallbackReply?.text ? 'complete' : 'offline',
    });

    return {
      sessionId: session.id,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      pendingConfirmation: null,
      clientActions: [],
      offline: !fallbackReply?.text,
    };
  }

  // Full Multi-Step Autonomous ReAct Reasoning Loop with Gemini
  const history = getSessionMessages(session.id, 24);
  const contents = history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const executedTools = [];
  const reasoningTrace = [];
  const clientActions = [];
  let pendingConfirmation = null;
  let finalText = '';

  const pushTrace = (phase, detail) => {
    const step = { phase, detail, at: new Date().toISOString() };
    reasoningTrace.push(step);
    trace?.(step);
  };

  try {
    let loopCount = 0;
    let currentContents = contents;

    pushTrace('thinking', 'Evaluating directive against PC Knowledge Matrix, memories, and live tools...');

    while (loopCount < 10) {
      loopCount += 1;
      throwIfAborted(signal);
      setPhase?.('thinking', `Cognitive cycle ${loopCount}`);

      const { response, usedModel } = await generateWithFallbackModels(
        ai,
        settings.aiModel,
        currentContents,
        {
          abortSignal: signal,
          systemInstruction,
          tools: [{ functionDeclarations: JARVIS_TOOL_DECLARATIONS }],
        }
      );

      const candidateContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls;

      if (!functionCalls || functionCalls.length === 0) {
        finalText = response.text || `At your service, ${settings.userTitle || 'Sir'}.`;
        pushTrace('synthesis', `Synthesized verified response via ${usedModel} (${loopCount} cycle${loopCount > 1 ? 's' : ''}).`);
        break;
      }

      throwIfAborted(signal);

      const needsApprovalCall = functionCalls.find((fc) => requiresConfirmation(fc.name, fc.args || {}));
      if (needsApprovalCall) {
        const tier = resolveEffectiveTier(needsApprovalCall.name, needsApprovalCall.args || {});
        const summary = summarizeToolCall(needsApprovalCall.name, needsApprovalCall.args || {});
        pendingConfirmation = createPendingConfirmation({
          sessionId: session.id,
          toolName: needsApprovalCall.name,
          tier,
          summary,
          args: needsApprovalCall.args || {},
        });
        pushTrace('security', `Paused for ${tier.toUpperCase()} authorization: ${summary}`);
        logActivity({
          category: 'security',
          action: `Authorization requested: ${summary}`,
          tier,
          target: needsApprovalCall.name,
          status: 'pending_confirmation',
        });
        eventBus.broadcast('confirmation-required', pendingConfirmation);

        finalText = `${settings.userTitle || 'Sir'}, this directive crosses a ${tier.toUpperCase()} authorization boundary: ${summary}. Shall I proceed?`;
        break;
      }

      const functionResponses = [];
      setPhase?.('acting', summarizeToolCall(functionCalls[0].name, functionCalls[0].args || {}));

      for (const fc of functionCalls) {
        throwIfAborted(signal);
        const summary = summarizeToolCall(fc.name, fc.args || {});
        pushTrace('tool', summary);
        let result;
        try {
          result = await executeToolCall(fc.name, fc.args || {});
          if (result?.clientOpenUrl) {
            clientActions.push({ type: 'open_url', url: result.clientOpenUrl });
          }
          executedTools.push({
            name: fc.name,
            args: fc.args || {},
            tier: resolveEffectiveTier(fc.name, fc.args || {}),
            ok: result?.ok !== false,
            summary,
          });
        } catch (err) {
          result = { ok: false, error: err.message };
          executedTools.push({
            name: fc.name,
            args: fc.args || {},
            tier: resolveEffectiveTier(fc.name, fc.args || {}),
            ok: false,
            summary,
            error: err.message,
          });
        }

        functionResponses.push({
          functionResponse: {
            id: fc.id,
            name: fc.name,
            response: { result },
          },
        });
      }

      currentContents = [
        ...currentContents,
        candidateContent || { role: 'model', parts: functionCalls.map((fc) => ({ functionCall: fc })) },
        { role: 'user', parts: functionResponses },
      ];
    }

    if (!finalText) {
      finalText = `Operations completed, ${settings.userTitle || 'Sir'}.`;
    }

    const assistantMsg = saveMessage({
      sessionId: session.id,
      role: 'assistant',
      content: finalText,
      toolCalls: executedTools.length > 0 ? executedTools : null,
      reasoningTrace: reasoningTrace.length > 0 ? reasoningTrace : null,
      pendingActionId: pendingConfirmation ? pendingConfirmation.id : null,
      status: pendingConfirmation ? 'awaiting_confirmation' : 'complete',
    });

    return {
      sessionId: session.id,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      pendingConfirmation,
      clientActions,
      offline: false,
    };
  } catch (err) {
    if (signal?.aborted || err?.name === 'AbortError') {
      logActivity({
        category: 'system',
        action: 'Cognitive task interrupted by user',
        tier: 'read_only',
        target: 'core',
        status: 'interrupted',
        details: executedTools.length ? `Completed before interrupt: ${executedTools.map((t) => t.name).join(', ')}` : '',
      });
      saveMessage({
        sessionId: session.id,
        role: 'assistant',
        content: '[Directive Interrupted — Standing By]',
        toolCalls: executedTools.length > 0 ? executedTools : null,
        reasoningTrace: reasoningTrace.length > 0 ? reasoningTrace : null,
        status: 'interrupted',
      });
      const abortErr = new Error('Interrupted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }

    // If cloud model failed, try Local Cognitive Intent before surfacing error!
    const localRescue = await executeLocalCognitiveIntent(trimmed, settings, { trace, setPhase });
    if (localRescue.handled) {
      const assistantMsg = saveMessage({
        sessionId: session.id,
        role: 'assistant',
        content: `${localRescue.text}\n\n[Executed via Local Cortex Fallback — Cloud Core reported: ${err.message}]`,
        toolCalls: localRescue.executedTools,
        reasoningTrace: localRescue.reasoningTrace,
        status: 'complete',
      });
      return {
        sessionId: session.id,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
        pendingConfirmation: null,
        clientActions: localRescue.clientActions,
        offline: false,
      };
    }

    const errorMsg = err.message || 'Upstream AI service error';
    logActivity({
      category: 'ai',
      action: 'AI reasoning request failed',
      tier: 'read_only',
      target: settings.aiModel || 'gemini',
      status: 'error',
      details: errorMsg,
    });
    const assistantMsg = saveMessage({
      sessionId: session.id,
      role: 'assistant',
      content: `I encountered an issue communicating with the cloud intelligence core, ${settings.userTitle || 'Sir'}: ${errorMsg}`,
      reasoningTrace: reasoningTrace.length > 0 ? reasoningTrace : null,
      status: 'error',
    });
    return {
      sessionId: session.id,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      pendingConfirmation: null,
      clientActions: [],
      error: errorMsg,
    };
  }
}

export async function resolveJarvisConfirmation({ confirmationId, approved }) {
  const pending = getPendingConfirmation(confirmationId);
  if (!pending) {
    throw new Error('Confirmation request not found.');
  }
  if (pending.status !== 'pending') {
    throw new Error(`Confirmation request was already ${pending.status}.`);
  }

  const settings = getAllSettings();
  const title = settings.userTitle || 'Sir';

  if (!approved) {
    resolvePendingConfirmation(confirmationId, 'denied');
    logActivity({
      category: 'security',
      action: `Denied: ${pending.summary}`,
      tier: pending.tier,
      target: pending.tool_name,
      status: 'denied',
    });
    const assistantMsg = saveMessage({
      sessionId: pending.session_id,
      role: 'assistant',
      content: `Very well, ${title}. I have aborted "${pending.summary}" and made no modifications.`,
      status: 'complete',
    });
    return { ok: true, approved: false, assistantMessage: assistantMsg };
  }

  resolvePendingConfirmation(confirmationId, 'approved');
  let toolResult;
  try {
    toolResult = await executeToolCall(pending.tool_name, pending.args);
  } catch (err) {
    toolResult = { ok: false, error: err.message };
  }

  logActivity({
    category: 'security',
    action: `Authorized & executed: ${pending.summary}`,
    tier: pending.tier,
    target: pending.tool_name,
    status: toolResult?.ok === false ? 'error' : 'completed',
    details: JSON.stringify(toolResult).slice(0, 400),
  });

  let reportText = '';
  const ai = getGeminiClient();
  if (ai) {
    try {
      const { response } = await generateWithFallbackModels(
        ai,
        settings.aiModel,
        `The user authorized "${pending.summary}". Tool "${pending.tool_name}" returned: ${JSON.stringify(toolResult).slice(0, 4000)}. Give a crisp, truthful 1-2 sentence report as J.A.R.V.I.S. to ${title}. Never claim success if ok is false.`,
        {}
      );
      reportText = response.text || '';
    } catch {
      reportText = '';
    }
  }

  if (!reportText) {
    reportText =
      toolResult?.ok === false
        ? `${title}, I attempted "${pending.summary}", but the system reported: ${toolResult.error}`
        : `Completed as authorized, ${title}: ${pending.summary}.${toolResult?.output ? `\n\nOutput:\n${String(toolResult.output).slice(0, 800)}` : ''}`;
  }

  const assistantMsg = saveMessage({
    sessionId: pending.session_id,
    role: 'assistant',
    content: reportText,
    toolCalls: [
      {
        name: pending.tool_name,
        args: pending.args,
        tier: pending.tier,
        ok: toolResult?.ok !== false,
        summary: pending.summary,
      },
    ],
    status: 'complete',
  });

  return {
    ok: true,
    approved: true,
    result: toolResult,
    assistantMessage: assistantMsg,
  };
}
