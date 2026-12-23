import {
  listAutomations,
  updateAutomation,
  listReminders,
  updateReminder,
  logActivity,
  getAllSettings,
} from '../../database/db.js';
import { getSystemTelemetry, runSafeDevCommand } from '../../windows/windowsAgent.js';
import { scanPcKnowledge } from '../../windows/pcKnowledge.js';
import { eventBus } from './eventBus.js';

let intervalHandle = null;

export async function runAutomationById(automation) {
  const now = new Date().toISOString();
  let resultSummary = '';
  let status = 'completed';

  try {
    if (automation.action_type === 'system_diagnostics') {
      const telemetry = await getSystemTelemetry();
      const payload = automation.action_payload ? JSON.parse(automation.action_payload) : {};
      const cpuWarn = telemetry.cpu.loadPercent > (payload.thresholdCpu || 85);
      const memWarn = telemetry.memory.usedPercent > (payload.thresholdMemory || 88);
      resultSummary = `CPU ${telemetry.cpu.loadPercent}%, RAM ${telemetry.memory.usedPercent}%, Internet ${telemetry.network.online ? 'Online' : 'Offline'}${cpuWarn || memWarn ? ' — Resource threshold exceeded' : ''}`;
      if (cpuWarn || memWarn) {
        eventBus.broadcast('proactive-alert', {
          title: 'Resource Load Advisory',
          message: `Sir, system telemetry reports CPU at ${telemetry.cpu.loadPercent}% and memory at ${telemetry.memory.usedPercent}%.`,
        });
      }
    } else if (automation.action_type === 'pc_knowledge_scan') {
      const scanRes = await scanPcKnowledge({ includeFiles: true });
      const p = scanRes.profile;
      resultSummary = `Indexed ${p.fileIndex?.filesCount || 0} files & ${p.installedApps?.length || 0} apps on ${p.hardware?.hostname || 'host'}.`;
    } else if (automation.action_type === 'workspace_check') {
      const gitRes = await runSafeDevCommand({ binary: 'git', args: ['status', '--short'], cwd: '.' });
      resultSummary = gitRes.ok
        ? gitRes.output
          ? `Modified workspace entries:\n${gitRes.output.slice(0, 240)}`
          : 'Working tree is clean.'
        : gitRes.error || 'Git repository check unavailable.';
    } else if (automation.action_type === 'daily_briefing') {
      const reminders = listReminders().filter((r) => r.status === 'pending');
      const telemetry = await getSystemTelemetry();
      resultSummary = `${reminders.length} pending reminder(s) · System ${telemetry.network.online ? 'Online' : 'Offline'} · CPU ${telemetry.cpu.loadPercent}%`;
      eventBus.broadcast('briefing-ready', { summary: resultSummary });
    } else {
      resultSummary = `Executed workflow "${automation.name}".`;
    }
  } catch (err) {
    status = 'error';
    resultSummary = err.message;
  }

  const updated = updateAutomation(automation.id, {
    last_run_at: now,
    last_status: status === 'completed' ? resultSummary : `Error: ${resultSummary}`,
  });

  logActivity({
    category: 'automation',
    action: `Ran workflow: ${automation.name}`,
    tier: 'read_only',
    target: automation.action_type,
    status,
    details: resultSummary,
  });

  eventBus.broadcast('automation-ran', updated);
  return { automation: updated, status, summary: resultSummary };
}

async function schedulerTick() {
  const settings = getAllSettings();
  if (settings.autonomyLevel === 'manual') return;

  const nowMs = Date.now();
  const reminders = listReminders();
  for (const rem of reminders) {
    if (rem.status === 'pending' && !rem.notified && rem.due_at) {
      const dueMs = Date.parse(rem.due_at);
      if (!Number.isNaN(dueMs) && dueMs <= nowMs) {
        updateReminder(rem.id, { notified: true });
        eventBus.broadcast('reminder-due', rem);
        logActivity({
          category: 'productivity',
          action: `Reminder due: ${rem.title}`,
          tier: 'read_only',
          target: rem.id,
          status: 'completed',
        });
      }
    }
  }

  const automations = listAutomations();
  for (const auto of automations) {
    if (!auto.enabled || auto.trigger_type !== 'interval') continue;
    const lastMs = auto.last_run_at ? Date.parse(auto.last_run_at) : 0;
    const intervalMs = Math.max(1, auto.schedule_minutes || 30) * 60 * 1000;
    if (!lastMs || nowMs - lastMs >= intervalMs) {
      await runAutomationById(auto);
    }
  }
}

export function startAutomationScheduler() {
  if (intervalHandle) return;
  intervalHandle = setInterval(() => {
    schedulerTick().catch(() => {});
  }, 30000);
}

export function stopAutomationScheduler() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
