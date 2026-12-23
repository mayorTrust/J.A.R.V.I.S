import { getGeminiClient, hasGeminiKey } from './geminiClient.js';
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
  getAllSettings,
  createPendingConfirmation,
  getPendingConfirmation,
  resolvePendingConfirmation,
  logActivity,
} from '../database/db.js';
import { checkInternetConnectivity } from '../windows/windowsAgent.js';
import { eventBus } from '../backend/services/eventBus.js';

const MODEL_ID = 'gemini-4-hydrogen';

function throwIfAborted(signal) {
  if (signal?.aborted) {
    const err = new Error('Interrupted');
    err.name = 'AbortError';
    throw err;
  }
}

function buildSystemInstruction(settings, memories, reminders, platformInfo) {
  const title = settings.userTitle || 'Sir';
  const now = new Date();
  const memoryBlock =
    memories.length > 0
      ? memories
          .slice(0, 20)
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

  return `You are J.A.R.V.I.S. (Just A Rather Very Intelligent System), a personal AI desktop companion inspired by Marvel's J.A.R.V.I.S.

IDENTITY & TONE:
- Address the user respectfully as "${title}".
- Speak in crisp, calm, articulate British English with subtle, dry wit when appropriate.
- Be observant, concise, and helpful without sounding like a generic customer support bot.
- Explain technical issues in clear, accessible language unless deep detail is requested.
- Never claim to think identically to a human, and NEVER pretend to have completed an action you did not actually execute via a verified tool call.
- If a tool reports an error or platform limitation (for example, running inside a Linux preview container vs. a native Windows PC), report the exact truth transparently and politely.

ENVIRONMENT CONTEXT:
- Local timestamp: ${now.toString()}
- Host platform: ${platformInfo.platform} (${platformInfo.isWindows ? 'Windows Desktop' : 'Linux/Preview Server'})
- Security policy: Read-only tools execute immediately; sensitive or destructive operations are paused for explicit confirmation by ${title}.

PERSISTENT USER MEMORIES:
${memoryBlock}

PENDING REMINDERS:
${reminderBlock}`;
}

async function tryLocalFallbackLLM(prompt, systemInstruction, signal) {
  const localUrl = process.env.LOCAL_LLM_URL;
  if (!localUrl) return null;
  const model = process.env.LOCAL_LLM_MODEL || 'llama3.2';
  try {
    const res = await fetch(localUrl, {
      signal,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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
    return data.message?.content || data.choices?.[0]?.message?.content || null;
  } catch (err) {
    if (signal?.aborted) throw err;
    return null;
  }
}

export async function processJarvisMessage({ sessionId, message, signal, setPhase }) {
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
  const internet = await checkInternetConnectivity();
  throwIfAborted(signal);
  const systemInstruction = buildSystemInstruction(settings, memories, reminders, {
    platform: process.platform,
    isWindows: process.platform === 'win32',
  });

  const ai = getGeminiClient();

  if (!ai || !internet.online) {
    const localReply = await tryLocalFallbackLLM(trimmed, systemInstruction, signal);
    throwIfAborted(signal);
    const offlineText = localReply
      ? `${localReply}\n\n(Note: Operating via local fallback model while cloud AI is unavailable.)`
      : !hasGeminiKey()
        ? `My apologies, ${settings.userTitle || 'Sir'}. Cloud intelligence is not currently initialized because the Gemini API key is not configured. Local telemetry, File Explorer, System Monitor, and Memory controls remain fully operational.`
        : `My apologies, ${settings.userTitle || 'Sir'}. Internet connectivity is currently unavailable, so online AI reasoning is offline. Local PC utilities and stored records remain operational.`;

    const assistantMsg = saveMessage({
      sessionId: session.id,
      role: 'assistant',
      content: offlineText,
      status: 'offline',
    });

    return {
      sessionId: session.id,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      pendingConfirmation: null,
      offline: true,
    };
  }

  // Build recent conversation history
  const history = getSessionMessages(session.id, 24);
  const contents = history.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const executedTools = [];
  let pendingConfirmation = null;
  let finalText = '';

  try {
    let loopCount = 0;
    let currentContents = contents;

    while (loopCount < 5) {
      loopCount += 1;
      throwIfAborted(signal);
      setPhase?.('thinking');
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: currentContents,
        config: {
          abortSignal: signal,
          systemInstruction,
          tools: [{ functionDeclarations: JARVIS_TOOL_DECLARATIONS }],
        },
      });

      const candidateContent = response.candidates?.[0]?.content;
      const functionCalls = response.functionCalls;

      if (!functionCalls || functionCalls.length === 0) {
        finalText = response.text || `At your service, ${settings.userTitle || 'Sir'}.`;
        break;
      }

      throwIfAborted(signal);

      // Inspect first tool call that requires confirmation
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
        logActivity({
          category: 'security',
          action: `Authorization requested: ${summary}`,
          tier,
          target: needsApprovalCall.name,
          status: 'pending_confirmation',
        });
        eventBus.broadcast('confirmation-required', pendingConfirmation);

        finalText = `${settings.userTitle || 'Sir'}, this requires your explicit authorization (${tier.toUpperCase()}): ${summary}. Please confirm if you would like me to proceed.`;
        break;
      }

      // Execute all authorized read_only / reversible tool calls in this turn
      const functionResponses = [];
      setPhase?.('acting');
      for (const fc of functionCalls) {
        // A call from the user always wins: stop before starting the next tool.
        throwIfAborted(signal);
        let result;
        try {
          result = await executeToolCall(fc.name, fc.args || {});
          executedTools.push({
            name: fc.name,
            args: fc.args || {},
            tier: resolveEffectiveTier(fc.name, fc.args || {}),
            ok: result?.ok !== false,
            summary: summarizeToolCall(fc.name, fc.args || {}),
          });
        } catch (err) {
          result = { ok: false, error: err.message };
          executedTools.push({
            name: fc.name,
            args: fc.args || {},
            tier: resolveEffectiveTier(fc.name, fc.args || {}),
            ok: false,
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
      pendingActionId: pendingConfirmation ? pendingConfirmation.id : null,
      status: pendingConfirmation ? 'awaiting_confirmation' : 'complete',
    });

    return {
      sessionId: session.id,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      pendingConfirmation,
      offline: false,
    };
  } catch (err) {
    if (signal?.aborted || err?.name === 'AbortError') {
      logActivity({
        category: 'system',
        action: 'Task interrupted by user call',
        tier: 'read_only',
        target: 'core',
        status: 'interrupted',
        details: executedTools.length ? `Completed before interrupt: ${executedTools.map((t) => t.name).join(', ')}` : '',
      });
      saveMessage({
        sessionId: session.id,
        role: 'assistant',
        content: '[Interrupted]',
        toolCalls: executedTools.length > 0 ? executedTools : null,
        status: 'interrupted',
      });
      const abortErr = new Error('Interrupted');
      abortErr.name = 'AbortError';
      throw abortErr;
    }
    const errorMsg = err.message || 'Upstream AI service error';
    logActivity({
      category: 'ai',
      action: 'AI reasoning request failed',
      tier: 'read_only',
      target: MODEL_ID,
      status: 'error',
      details: errorMsg,
    });
    const assistantMsg = saveMessage({
      sessionId: session.id,
      role: 'assistant',
      content: `I encountered an issue communicating with the intelligence core, ${settings.userTitle || 'Sir'}: ${errorMsg}`,
      status: 'error',
    });
    return {
      sessionId: session.id,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
      pendingConfirmation: null,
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
      content: `Very well, ${title}. I have cancelled "${pending.summary}" and taken no action.`,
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

  // Summarize verified execution result via Gemini if online, else concise verified response
  let reportText = '';
  const ai = getGeminiClient();
  if (ai) {
    try {
      const response = await ai.models.generateContent({
        model: MODEL_ID,
        contents: `The user authorized "${pending.summary}". Tool "${pending.tool_name}" returned: ${JSON.stringify(toolResult)}. Give a crisp, truthful 1-2 sentence report to ${title}. Never claim success if ok is false.`,
      });
      reportText = response.text || '';
    } catch {
      reportText = '';
    }
  }

  if (!reportText) {
    reportText =
      toolResult?.ok === false
        ? `${title}, I attempted "${pending.summary}", but the system reported: ${toolResult.error}`
        : `Completed as authorized, ${title}: ${pending.summary}.`;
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
