import { useEffect, useState } from 'react';
import { Play, Plus, Trash2, CheckCircle2, Circle } from 'lucide-react';
import { api } from '../utils/api.js';

export function AutomationLabPage() {
  const [automations, setAutomations] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [actionType, setActionType] = useState('system_diagnostics');
  const [triggerType, setTriggerType] = useState('interval');
  const [scheduleMinutes, setScheduleMinutes] = useState(60);
  const [reminderTitle, setReminderTitle] = useState('');
  const [reminderDue, setReminderDue] = useState('');
  const [runResult, setRunResult] = useState('');

  const loadAll = async () => {
    const [aRes, rRes] = await Promise.all([api.listAutomations(), api.listReminders()]);
    if (aRes.ok) setAutomations(aRes.automations || []);
    if (rRes.ok) setReminders(rRes.reminders || []);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleCreateAutomation = async (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    const res = await api.createAutomation({
      name: name.trim(),
      description: description.trim() || 'Authorized automated routine.',
      trigger_type: triggerType,
      schedule_minutes: Number(scheduleMinutes) || 60,
      action_type: actionType,
      enabled: true,
    });
    if (res.ok) {
      setName('');
      setDescription('');
      loadAll();
    }
  };

  const handleToggleAutomation = async (auto) => {
    await api.updateAutomation(auto.id, { enabled: !auto.enabled });
    loadAll();
  };

  const handleRunNow = async (auto) => {
    setRunResult(`Running "${auto.name}"...`);
    const res = await api.runAutomation(auto.id);
    if (res.ok) {
      setRunResult(`${auto.name}: ${res.summary}`);
      loadAll();
    } else {
      setRunResult(res.error || 'Workflow execution failed.');
    }
  };

  const handleCreateReminder = async (e) => {
    e.preventDefault();
    if (!reminderTitle.trim()) return;
    const res = await api.addReminder({
      title: reminderTitle.trim(),
      dueAt: reminderDue || null,
    });
    if (res.ok) {
      setReminderTitle('');
      setReminderDue('');
      loadAll();
    }
  };

  const toggleReminder = async (rem) => {
    await api.updateReminder(rem.id, { status: rem.status === 'completed' ? 'pending' : 'completed' });
    loadAll();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#0A0A0A]">Automation Lab</h1>
        <p className="text-xs text-[#525252] mt-1">
          Configure supervised background routines, workspace checks, and scheduled reminders.
        </p>
      </div>

      {runResult && (
        <div className="px-4 py-2.5 rounded-lg border border-black/20 bg-[#F7F7F7] text-xs text-[#0A0A0A] whitespace-pre-wrap">
          {runResult}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Automations Column */}
        <div className="lg:col-span-7 space-y-5">
          <div className="border border-black/10 bg-[#F7F7F7] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Workflows & Routines</h2>
            <div className="divide-y divide-black/10">
              {automations.map((auto) => (
                <div key={auto.id} className="py-3.5 flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-medium text-[#0A0A0A]">{auto.name}</span>
                      <span className="text-[11px] font-mono text-[#525252]">
                        {auto.trigger_type === 'interval' ? `Every ${auto.schedule_minutes}m` : 'Manual'}
                      </span>
                    </div>
                    <p className="text-xs text-[#525252]">{auto.description}</p>
                    {auto.last_status && (
                      <p className="text-[11px] font-mono text-[#525252] pt-1">
                        Last run: {auto.last_status}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleAutomation(auto)}
                      className={`px-3 py-1.5 text-xs rounded-md border ${
                        auto.enabled
                          ? 'border-black bg-white text-black font-medium'
                          : 'border-black/15 bg-white text-[#525252]'
                      }`}
                    >
                      {auto.enabled ? 'Enabled' : 'Paused'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRunNow(auto)}
                      className="px-3 py-1.5 text-xs font-medium rounded-md bg-black text-white hover:bg-neutral-800 flex items-center gap-1"
                    >
                      <Play className="w-3 h-3" />
                      <span>Run</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteAutomation(auto.id);
                        loadAll();
                      }}
                      className="p-1.5 text-[#525252] hover:text-black"
                      title="Delete workflow"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Create Workflow Form */}
          <form onSubmit={handleCreateAutomation} className="border border-black/10 bg-[#F7F7F7] rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#0A0A0A]">Create Workflow</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Workflow name..."
                className="bg-white border border-black/15 rounded-lg px-3 py-2 text-xs text-[#0A0A0A] placeholder:text-[#737373]"
              />
              <select
                value={actionType}
                onChange={(e) => setActionType(e.target.value)}
                className="bg-white border border-black/15 rounded-lg px-3 py-2 text-xs text-[#0A0A0A]"
              >
                <option value="system_diagnostics">System Diagnostics Sweep</option>
                <option value="workspace_check">Workspace Git Status Check</option>
                <option value="daily_briefing">Daily Briefing Summary</option>
              </select>
              <select
                value={triggerType}
                onChange={(e) => setTriggerType(e.target.value)}
                className="bg-white border border-black/15 rounded-lg px-3 py-2 text-xs text-[#0A0A0A]"
              >
                <option value="interval">Interval Schedule</option>
                <option value="manual">Manual Trigger Only</option>
              </select>
              {triggerType === 'interval' && (
                <input
                  type="number"
                  min="1"
                  max="1440"
                  value={scheduleMinutes}
                  onChange={(e) => setScheduleMinutes(e.target.value)}
                  placeholder="Minutes"
                  className="bg-white border border-black/15 rounded-lg px-3 py-2 text-xs font-mono text-[#0A0A0A]"
                />
              )}
            </div>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description..."
              className="w-full bg-white border border-black/15 rounded-lg px-3 py-2 text-xs text-[#0A0A0A] placeholder:text-[#737373]"
            />
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium rounded-lg bg-black text-white hover:bg-neutral-800 flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Workflow</span>
            </button>
          </form>
        </div>

        {/* Reminders & Tasks Column */}
        <div className="lg:col-span-5 space-y-5">
          <div className="border border-black/10 bg-[#F7F7F7] rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Tasks & Reminders</h2>

            <form onSubmit={handleCreateReminder} className="space-y-2.5">
              <input
                type="text"
                value={reminderTitle}
                onChange={(e) => setReminderTitle(e.target.value)}
                placeholder="New reminder or task..."
                className="w-full bg-white border border-black/15 rounded-lg px-3 py-2 text-xs text-[#0A0A0A] placeholder:text-[#737373]"
              />
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  value={reminderDue}
                  onChange={(e) => setReminderDue(e.target.value)}
                  className="flex-1 bg-white border border-black/15 rounded-lg px-3 py-1.5 text-xs font-mono text-[#0A0A0A]"
                />
                <button
                  type="submit"
                  className="px-4 py-1.5 text-xs font-medium rounded-lg bg-black text-white hover:bg-neutral-800 whitespace-nowrap"
                >
                  Save
                </button>
              </div>
            </form>

            <div className="divide-y divide-black/10 max-h-[420px] overflow-y-auto">
              {reminders.map((rem) => (
                <div key={rem.id} className="py-3 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => toggleReminder(rem)}
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1"
                  >
                    {rem.status === 'completed' ? (
                      <CheckCircle2 className="w-4 h-4 text-black shrink-0 mt-0.5" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#525252] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className={`text-xs ${rem.status === 'completed' ? 'line-through text-[#737373]' : 'text-[#0A0A0A]'}`}>
                        {rem.title}
                      </p>
                      {rem.due_at && (
                        <p className="text-[11px] font-mono text-[#525252] mt-0.5">{rem.due_at}</p>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.deleteReminder(rem.id);
                      loadAll();
                    }}
                    className="text-[#525252] hover:text-black"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
              {reminders.length === 0 && (
                <p className="py-6 text-xs text-[#525252] text-center">No reminders created yet.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
