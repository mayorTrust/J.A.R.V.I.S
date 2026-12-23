import { useEffect, useState } from 'react';
import { Save, Volume2 } from 'lucide-react';
import { api } from '../utils/api.js';

export function SettingsPage({ settings, voice, onSaveSettings, onTestVoice }) {
  const [form, setForm] = useState(settings || {});
  const [startupInfo, setStartupInfo] = useState(null);
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    setForm(settings || {});
  }, [settings]);

  useEffect(() => {
    api.getStartupStatus().then((res) => {
      if (res.ok) setStartupInfo(res);
    });
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    const updated = await onSaveSettings(form);
    if (updated) {
      if (window.jarvisDesktop?.setAutoLaunch) {
        await window.jarvisDesktop.setAutoLaunch(Boolean(form.autoLaunchOnBoot));
      } else {
        await api.setStartup(Boolean(form.autoLaunchOnBoot));
      }
      setSavedNotice('Settings saved.');
      setTimeout(() => setSavedNotice(''), 3000);
    }
  };

  const enGbVoices = (voice?.availableVoices || []).filter((v) =>
    v.lang.toLowerCase().startsWith('en')
  );

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#D6D6D6]">Settings</h1>
          <p className="text-xs text-[#9B9A98] mt-1">
            Configure voice synthesis, wake phrases, Windows startup behaviour, autonomy, and security gates.
          </p>
        </div>
        <button
          type="submit"
          className="px-4 py-2 text-xs font-medium rounded-lg bg-[#9F654F] text-[#11100D] hover:bg-[#B2765F] flex items-center gap-1.5"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save Configuration</span>
        </button>
      </div>

      {savedNotice && (
        <div className="px-4 py-2 rounded-lg border border-[#394030] bg-[#394030]/30 text-xs text-[#D6D6D6]">
          {savedNotice}
        </div>
      )}

      {/* Voice & Speech */}
      <section className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#D6D6D6]">Voice Intelligence</h2>
          <button
            type="button"
            onClick={() => onTestVoice('Good day, Sir. J.A.R.V.I.S. vocal diagnostics are calibrated and nominal.')}
            className="px-3 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center gap-1.5"
          >
            <Volume2 className="w-3.5 h-3.5 text-[#9F654F]" />
            <span>Test Voice</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="text-[#9B9A98]">Voice Engine</span>
            <select
              value={form.voiceEngine || 'hybrid'}
              onChange={(e) => setForm({ ...form, voiceEngine: e.target.value })}
              className="w-full bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-3 py-2 text-xs text-[#D6D6D6]"
            >
              <option value="hybrid">Hybrid (Gemini British Neural + Local Fallback)</option>
              <option value="browser">Local Windows / Browser Speech Only</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#9B9A98]">Local Fallback Voice (British English preferred)</span>
            <select
              value={form.voiceName || ''}
              onChange={(e) => setForm({ ...form, voiceName: e.target.value })}
              className="w-full bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-3 py-2 text-xs text-[#D6D6D6]"
            >
              <option value="">Auto-select British English Voice</option>
              {enGbVoices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#9B9A98]">Speaking Speed</span>
              <span className="font-mono tabular-nums text-[#D6D6D6]">{form.speechRate ?? 1.0}x</span>
            </div>
            <input
              type="range"
              min="0.75"
              max="1.35"
              step="0.05"
              value={form.speechRate ?? 1.0}
              onChange={(e) => setForm({ ...form, speechRate: Number(e.target.value) })}
              className="w-full accent-[#9F654F]"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#9B9A98]">Voice Volume</span>
              <span className="font-mono tabular-nums text-[#D6D6D6]">
                {Math.round((form.speechVolume ?? 0.95) * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.05"
              value={form.speechVolume ?? 0.95}
              onChange={(e) => setForm({ ...form, speechVolume: Number(e.target.value) })}
              className="w-full accent-[#9F654F]"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <label className="flex items-center justify-between p-3 rounded-lg bg-[#11100D] border border-[#D6D6D6]/10 text-xs">
            <span className="text-[#D6D6D6]">Wake-word filter (&ldquo;Hey JARVIS&rdquo; / &ldquo;JARVIS&rdquo;)</span>
            <input
              type="checkbox"
              checked={Boolean(form.wakeWordEnabled)}
              onChange={(e) => setForm({ ...form, wakeWordEnabled: e.target.checked })}
              className="accent-[#9F654F]"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#11100D] border border-[#D6D6D6]/10 text-xs">
            <span className="text-[#D6D6D6]">Continuous Conversation Mode</span>
            <input
              type="checkbox"
              checked={Boolean(form.continuousMode)}
              onChange={(e) => setForm({ ...form, continuousMode: e.target.checked })}
              className="accent-[#9F654F]"
            />
          </label>
        </div>
      </section>

      {/* Windows Integration & Startup */}
      <section className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-6 space-y-4">
        <h2 className="text-sm font-semibold text-[#D6D6D6]">Windows Desktop & Startup</h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-center justify-between p-3 rounded-lg bg-[#11100D] border border-[#D6D6D6]/10 text-xs">
            <div>
              <span className="text-[#D6D6D6] block">Launch when Windows starts</span>
              <span className="text-[11px] text-[#9B9A98]">
                {startupInfo?.method || 'Windows Login Registry'}
              </span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(form.autoLaunchOnBoot)}
              onChange={(e) => setForm({ ...form, autoLaunchOnBoot: e.target.checked })}
              className="accent-[#9F654F]"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#11100D] border border-[#D6D6D6]/10 text-xs">
            <span className="text-[#D6D6D6]">Announce Startup Greeting</span>
            <input
              type="checkbox"
              checked={Boolean(form.startupGreetingEnabled)}
              onChange={(e) => setForm({ ...form, startupGreetingEnabled: e.target.checked })}
              className="accent-[#9F654F]"
            />
          </label>
        </div>

        <label className="block space-y-1.5 text-xs">
          <span className="text-[#9B9A98]">Startup Greeting Template</span>
          <input
            type="text"
            value={form.startupGreetingTemplate || ''}
            onChange={(e) => setForm({ ...form, startupGreetingTemplate: e.target.value })}
            className="w-full bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-3 py-2 text-xs text-[#D6D6D6]"
          />
        </label>

        <label className="block space-y-1.5 text-xs max-w-xs">
          <span className="text-[#9B9A98]">Preferred Form of Address</span>
          <input
            type="text"
            value={form.userTitle || 'Sir'}
            onChange={(e) => setForm({ ...form, userTitle: e.target.value })}
            className="w-full bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-3 py-2 text-xs text-[#D6D6D6]"
          />
        </label>
      </section>

      {/* Security, Permissions & Autonomy */}
      <section className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-6 space-y-4">
        <h2 className="text-sm font-semibold text-[#D6D6D6]">Security, Permissions & Memory</h2>

        <label className="block space-y-1.5 text-xs max-w-sm">
          <span className="text-[#9B9A98]">Autonomy Level</span>
          <select
            value={form.autonomyLevel || 'supervised'}
            onChange={(e) => setForm({ ...form, autonomyLevel: e.target.value })}
            className="w-full bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-3 py-2 text-xs text-[#D6D6D6]"
          >
            <option value="manual">Manual (Only respond when directly prompted)</option>
            <option value="supervised">Supervised (Run enabled workflows & due reminders)</option>
            <option value="proactive">Proactive (Advisory notifications on system events)</option>
          </select>
        </label>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-center justify-between p-3 rounded-lg bg-[#11100D] border border-[#D6D6D6]/10 text-xs">
            <span className="text-[#D6D6D6]">Auto-approve reversible operations</span>
            <input
              type="checkbox"
              checked={Boolean(form.autoApproveReversible)}
              onChange={(e) => setForm({ ...form, autoApproveReversible: e.target.checked })}
              className="accent-[#9F654F]"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#11100D] border border-[#D6D6D6]/10 text-xs">
            <span className="text-[#D6D6D6]">Require confirmation for sensitive actions</span>
            <input
              type="checkbox"
              checked={Boolean(form.confirmSensitive)}
              onChange={(e) => setForm({ ...form, confirmSensitive: e.target.checked })}
              className="accent-[#9F654F]"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#11100D] border border-[#D6D6D6]/10 text-xs">
            <span className="text-[#D6D6D6]">Always confirm destructive actions (Locked)</span>
            <input type="checkbox" checked disabled className="accent-[#9F654F] opacity-60" />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#11100D] border border-[#D6D6D6]/10 text-xs">
            <span className="text-[#D6D6D6]">Persist long-term memories across sessions</span>
            <input
              type="checkbox"
              checked={Boolean(form.memoryRetention)}
              onChange={(e) => setForm({ ...form, memoryRetention: e.target.checked })}
              className="accent-[#9F654F]"
            />
          </label>
        </div>
      </section>
    </form>
  );
}
