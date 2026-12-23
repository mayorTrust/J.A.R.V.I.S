import {
  addMindThought,
  listMindThoughts,
  listReminders,
  getAllSettings,
  logActivity,
} from '../database/db.js';
import { getSystemTelemetry, runSafeDevCommand } from '../windows/windowsAgent.js';
import { scanPcKnowledge, getCachedPcProfile, getPcAwarenessBrief } from '../windows/pcKnowledge.js';
import { getGeminiClient, resolveGeminiModel } from '../ai/geminiClient.js';
import { eventBus } from '../backend/services/eventBus.js';

let mindTimer = null;
let lastReflectionAt = 0;

function publishThought({ kind, title, content, priority = 3 }) {
  const recent = listMindThoughts({ limit: 5 });
  // Avoid duplicating identical consecutive thoughts
  if (recent.some((t) => t.title === title && t.content === content)) {
    return null;
  }
  const thought = addMindThought({ kind, title, content, priority });
  eventBus.broadcast('mind-thought', thought);
  return thought;
}

export async function runAutonomousReflection({ manual = false } = {}) {
  const settings = getAllSettings();
  if (!manual && (!settings.autonomousMindEnabled || settings.autonomyLevel === 'manual')) {
    return { skipped: true, reason: 'Autonomous mind is paused in Settings.' };
  }

  const [telemetry, gitStatus] = await Promise.all([
    getSystemTelemetry().catch(() => null),
    runSafeDevCommand({ binary: 'git', args: ['status', '--short'], cwd: '.' }).catch(() => ({ ok: false })),
  ]);

  const profile = getCachedPcProfile();
  const pendingReminders = listReminders().filter((r) => r.status === 'pending');
  const title = settings.userTitle || 'Sir';
  const generated = [];

  // 1. Ensure PC Knowledge Matrix is fresh
  if (!profile.hardware || !profile.fileIndex?.lastIndexedAt) {
    await scanPcKnowledge({ includeFiles: true }).catch(() => {});
  }

  // 2. Deterministic real-time tactical observations (works 100% offline too)
  if (telemetry) {
    if (telemetry.cpu.loadPercent >= 82) {
      const topProc = telemetry.processes?.top?.[0];
      const t = publishThought({
        kind: 'alert',
        title: 'Elevated Processor Load Detected',
        content: `${title}, CPU utilization has climbed to ${telemetry.cpu.loadPercent}%${topProc ? `, led by "${topProc.name}" (${topProc.cpu}% CPU)` : ''}. I can inspect or throttle heavy processes on your command.`,
        priority: 5,
      });
      if (t) generated.push(t);
    }

    if (telemetry.memory.usedPercent >= 85) {
      const t = publishThought({
        kind: 'alert',
        title: 'Memory Pressure Advisory',
        content: `${title}, RAM allocation is at ${telemetry.memory.usedPercent}%. Consider closing idle memory-intensive applications to preserve responsiveness.`,
        priority: 4,
      });
      if (t) generated.push(t);
    }

    if (telemetry.storage.usedPercent >= 90) {
      const t = publishThought({
        kind: 'advisory',
        title: 'Primary Storage Approaching Capacity',
        content: `Primary drive ${telemetry.storage.mount} is ${telemetry.storage.usedPercent}% full. I can help locate large files or archive old workspace assets.`,
        priority: 4,
      });
      if (t) generated.push(t);
    }
  }

  // 3. Neural LLM Reflection when online & triggered manually or on periodic cadence
  const ai = getGeminiClient();
  const now = Date.now();
  const shouldUseLLM = ai && telemetry?.network?.online && (manual || now - lastReflectionAt > 10 * 60 * 1000);

  if (shouldUseLLM) {
    lastReflectionAt = now;
    try {
      const pcBrief = getPcAwarenessBrief();
      const topProcs = (telemetry?.processes?.top || [])
        .slice(0, 6)
        .map((p) => `${p.name}(CPU:${p.cpu}%,MEM:${p.mem}%)`)
        .join(', ');
      const gitLine = gitStatus?.ok
        ? gitStatus.output
          ? `${gitStatus.output.split('\n').length} modified workspace file(s)`
          : 'clean git tree'
        : 'non-git workspace';

      const prompt = `You are J.A.R.V.I.S.'s autonomous subconscious mind observing ${title}'s computer right now.
Generate ONE concise, genuinely insightful, witty or tactically useful autonomous observation (max 2 sentences) based ONLY on these verified facts.
Return STRICT JSON with keys: {"kind":"insight"|"advisory"|"optimization","title":"3-6 word HUD title","content":"1-2 crisp sentences addressed to ${title}"}.

LIVE STATE:
${pcBrief}
TELEMETRY: CPU ${telemetry?.cpu?.loadPercent ?? 0}%, RAM ${telemetry?.memory?.usedPercent ?? 0}%, Disk ${telemetry?.storage?.usedPercent ?? 0}%, Processes: ${topProcs}
WORKSPACE: ${gitLine}
PENDING REMINDERS: ${pendingReminders.length > 0 ? pendingReminders.slice(0, 4).map((r) => r.title).join('; ') : 'None'}`;

      const model = resolveGeminiModel(settings.aiModel);
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { responseMimeType: 'application/json' },
      });
      const raw = (response.text || '').trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(raw);
      if (parsed?.title && parsed?.content) {
        const t = publishThought({
          kind: parsed.kind || 'insight',
          title: String(parsed.title).slice(0, 80),
          content: String(parsed.content).slice(0, 420),
          priority: 3,
        });
        if (t) generated.push(t);
      }
    } catch {
      // Fall back to deterministic insight below if manual
    }
  }

  if (manual && generated.length === 0) {
    const freshProfile = getCachedPcProfile();
    const t = publishThought({
      kind: 'insight',
      title: 'Autonomous Telemetry & Cortex Synthesis',
      content: `${title}, all systems are nominal: CPU at ${telemetry?.cpu?.loadPercent ?? 0}%, memory at ${telemetry?.memory?.usedPercent ?? 0}%, ${freshProfile.fileIndex.filesCount} files indexed across your PC, and ${pendingReminders.length} pending reminder(s) queued.`,
      priority: 3,
    });
    if (t) generated.push(t);
  }

  if (generated.length > 0) {
    logActivity({
      category: 'mind',
      action: `Autonomous mind generated ${generated.length} cognitive observation(s)`,
      tier: 'read_only',
      target: generated[0].title,
      status: 'completed',
    });
  }

  return { ok: true, generated, thoughts: listMindThoughts({ limit: 20 }) };
}

export function startAutonomousMindLoop() {
  if (mindTimer) return;

  // Initial silent PC Knowledge scan & first cognitive pulse shortly after boot
  setTimeout(async () => {
    try {
      await scanPcKnowledge({ includeFiles: true });
      const profile = getCachedPcProfile();
      const settings = getAllSettings();
      publishThought({
        kind: 'system',
        title: 'PC Knowledge Matrix Synchronized',
        content: `${settings.userTitle || 'Sir'}, I have mapped ${profile.fileIndex.filesCount} files and ${profile.installedApps.length} applications on ${profile.hardware?.hostname || 'this workstation'}. Neural cortex is standing by.`,
        priority: 3,
      });
    } catch {
      // non-fatal
    }
  }, 2000);

  mindTimer = setInterval(() => {
    runAutonomousReflection({ manual: false }).catch(() => {});
  }, 120000);
}

export function stopAutonomousMindLoop() {
  if (mindTimer) {
    clearInterval(mindTimer);
    mindTimer = null;
  }
}
