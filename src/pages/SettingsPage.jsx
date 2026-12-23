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
      setSavedNotice('Core configuration synchronized.');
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
          <h1 className="font-hud text-lg font-bold tracking-[0.18em] text-black uppercase">
            Core Configuration
          </h1>
          <p className="text-xs text-[#525252] mt-1">
            Calibrate J.A.R.V.I.S.&apos;s neural brain, browser preferences, PC knowledge access, vocal synthesis, and security protocols.
          </p>
        </div>
        <button
          type="submit"
          className="hud-btn-primary px-4 py-2 text-xs font-mono uppercase rounded-lg flex items-center gap-1.5"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save Matrix</span>
        </button>
      </div>

      {savedNotice && (
        <div className="px-4 py-2 rounded-lg border border-black bg-black text-xs font-mono text-white">
          ▸ {savedNotice}
        </div>
      )}

      {/* Neural Brain, Browser & PC Knowledge */}
      <section className="hud-panel rounded-xl p-6 space-y-4">
        <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
          Neural Core, Browser &amp; PC Control
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Primary Gemini Model</span>
            <select
              value={form.aiModel || 'gemini-2.5-flash'}
              onChange={(e) => setForm({ ...form, aiModel: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs font-mono"
            >
              <option value="gemini-2.5-flash">gemini-2.5-flash (Fast &amp; Reasoning)</option>
              <option value="gemini-2.5-pro">gemini-2.5-pro (Deep Reasoning)</option>
              <option value="gemini-2.0-flash">gemini-2.0-flash (Balanced)</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Preferred Desktop Browser</span>
            <select
              value={form.preferredBrowser || 'default'}
              onChange={(e) => setForm({ ...form, preferredBrowser: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs"
            >
              <option value="default">System Default Browser</option>
              <option value="chrome">Google Chrome</option>
              <option value="edge">Microsoft Edge</option>
              <option value="firefox">Mozilla Firefox</option>
              <option value="brave">Brave Browser</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Default Search Engine</span>
            <select
              value={form.searchEngine || 'google'}
              onChange={(e) => setForm({ ...form, searchEngine: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs"
            >
              <option value="google">Google</option>
              <option value="duckduckgo">DuckDuckGo</option>
              <option value="bing">Bing</option>
              <option value="youtube">YouTube</option>
              <option value="github">GitHub</option>
            </select>
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <div>
              <span className="text-[#0A0A0A] font-medium block">Autonomous Subconscious Mind Loop</span>
              <span className="text-[11px] text-[#737373]">Periodically observes your PC and generates insights</span>
            </div>
            <input
              type="checkbox"
              checked={form.autonomousMindEnabled !== false}
              onChange={(e) => setForm({ ...form, autonomousMindEnabled: e.target.checked })}
              className="accent-black"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <div>
              <span className="text-[#0A0A0A] font-medium block">Full User-Profile PC Knowledge Access</span>
              <span className="text-[11px] text-[#737373]">Allow indexing Desktop, Documents, Downloads, Projects</span>
            </div>
            <input
              type="checkbox"
              checked={form.fullPcAccessEnabled !== false}
              onChange={(e) => setForm({ ...form, fullPcAccessEnabled: e.target.checked })}
              className="accent-black"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <span className="text-[#0A0A0A] font-medium">Stark HUD Audio Effects (Web Audio Chimes)</span>
            <input
              type="checkbox"
              checked={form.hudSoundEffects !== false}
              onChange={(e) => setForm({ ...form, hudSoundEffects: e.target.checked })}
              className="accent-black"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <span className="text-[#0A0A0A] font-medium">Persist Long-Term Memories Across Sessions</span>
            <input
              type="checkbox"
              checked={Boolean(form.memoryRetention)}
              onChange={(e) => setForm({ ...form, memoryRetention: e.target.checked })}
              className="accent-black"
            />
          </label>
        </div>
      </section>

      {/* Voice Intelligence */}
      <section className="hud-panel rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
            Vocal Synthesis &amp; Acoustics
          </h2>
          <button
            type="button"
            onClick={() =>
              onTestVoice('Good day, Sir. J.A.R.V.I.S. Mark Seven vocal diagnostics are calibrated and nominal.')
            }
            className="hud-btn-ghost px-3 py-1.5 text-xs rounded-md flex items-center gap-1.5"
          >
            <Volume2 className="w-3.5 h-3.5 text-black" />
            <span>Test Voice</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Voice Output Engine (TTS)</span>
            <select
              value={form.voiceEngine || 'hybrid'}
              onChange={(e) => setForm({ ...form, voiceEngine: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs"
            >
              <option value="hybrid">Hybrid (Gemini Neural WAV + Browser Fallback)</option>
              <option value="browser">Local Browser / Windows Speech Only (Instant)</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Gemini Neural Voice Persona</span>
            <select
              value={form.ttsVoice || 'Charon'}
              onChange={(e) => setForm({ ...form, ttsVoice: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs"
            >
              <option value="Charon">Charon (Deep, Calm, J.A.R.V.I.S. Tone)</option>
              <option value="Fenrir">Fenrir (Authoritative, Crisp)</option>
              <option value="Puck">Puck (Warm, Conversational)</option>
              <option value="Kore">Kore (Clear, Composed)</option>
              <option value="Aoede">Aoede (Articulate, Smooth)</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Voice Input Engine (STT)</span>
            <select
              value={form.sttEngine || 'auto'}
              onChange={(e) => setForm({ ...form, sttEngine: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs"
            >
              <option value="auto">Auto (Live Browser Speech + Neural Mic Failover)</option>
              <option value="browser">Live Browser Speech Recognition Only</option>
              <option value="neural">Neural Mic Recorder (Gemini / Groq Whisper)</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Speech Recognition Language</span>
            <select
              value={form.sttLang || 'en-US'}
              onChange={(e) => setForm({ ...form, sttLang: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs font-mono"
            >
              <option value="en-US">English (US) — en-US</option>
              <option value="en-GB">English (UK) — en-GB</option>
              <option value="en-AU">English (AU) — en-AU</option>
              <option value="en-IN">English (IN) — en-IN</option>
              <option value="fr-FR">French — fr-FR</option>
              <option value="es-ES">Spanish — es-ES</option>
              <option value="de-DE">German — de-DE</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Local Fallback Voice (British English)</span>
            <select
              value={form.voiceName || ''}
              onChange={(e) => setForm({ ...form, voiceName: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs"
            >
              <option value="">Auto-select Best Natural British Voice</option>
              {enGbVoices.map((v) => (
                <option key={v.name} value={v.name}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Microphone Input Device</span>
            <select
              value={form.micDeviceId || ''}
              onChange={(e) => setForm({ ...form, micDeviceId: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs"
            >
              <option value="">System Default Microphone</option>
              {(voice?.microphones || []).map((m) => (
                <option key={m.deviceId} value={m.deviceId}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#525252]">Speaking Speed</span>
              <span className="font-mono tabular-nums text-black font-semibold">{form.speechRate ?? 1.0}x</span>
            </div>
            <input
              type="range"
              min="0.75"
              max="1.35"
              step="0.05"
              value={form.speechRate ?? 1.0}
              onChange={(e) => setForm({ ...form, speechRate: Number(e.target.value) })}
              className="w-full accent-black"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#525252]">Voice Volume</span>
              <span className="font-mono tabular-nums text-black font-semibold">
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
              className="w-full accent-black"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <span className="text-[#0A0A0A] font-medium">Wake-word filter (&ldquo;Hey JARVIS&rdquo; / &ldquo;JARVIS&rdquo;)</span>
            <input
              type="checkbox"
              checked={Boolean(form.wakeWordEnabled)}
              onChange={(e) => setForm({ ...form, wakeWordEnabled: e.target.checked })}
              className="accent-black"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <span className="text-[#0A0A0A] font-medium">Continuous Conversation Mode</span>
            <input
              type="checkbox"
              checked={Boolean(form.continuousMode)}
              onChange={(e) => setForm({ ...form, continuousMode: e.target.checked })}
              className="accent-black"
            />
          </label>
        </div>
      </section>

      {/* Windows Integration & Security */}
      <section className="hud-panel rounded-xl p-6 space-y-4">
        <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
          Windows Integration &amp; Authorization Gates
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <div>
              <span className="text-[#0A0A0A] font-medium block">Launch when Windows starts</span>
              <span className="text-[11px] text-[#737373]">
                {startupInfo?.method || 'Windows Login Registry'}
              </span>
            </div>
            <input
              type="checkbox"
              checked={Boolean(form.autoLaunchOnBoot)}
              onChange={(e) => setForm({ ...form, autoLaunchOnBoot: e.target.checked })}
              className="accent-black"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <span className="text-[#0A0A0A] font-medium">Announce Startup Greeting</span>
            <input
              type="checkbox"
              checked={Boolean(form.startupGreetingEnabled)}
              onChange={(e) => setForm({ ...form, startupGreetingEnabled: e.target.checked })}
              className="accent-black"
            />
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Autonomy Level</span>
            <select
              value={form.autonomyLevel || 'proactive'}
              onChange={(e) => setForm({ ...form, autonomyLevel: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs"
            >
              <option value="manual">Manual (Only respond when prompted)</option>
              <option value="supervised">Supervised (Enabled routines &amp; reminders)</option>
              <option value="proactive">Proactive (Autonomous mind &amp; advisories)</option>
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="text-[#525252]">Preferred Form of Address</span>
            <input
              type="text"
              value={form.userTitle || 'Sir'}
              onChange={(e) => setForm({ ...form, userTitle: e.target.value })}
              className="w-full hud-input rounded-lg px-3 py-2 text-xs"
            />
          </label>
        </div>

        <label className="block space-y-1.5 text-xs">
          <span className="text-[#525252]">Startup Greeting Template</span>
          <input
            type="text"
            value={form.startupGreetingTemplate || ''}
            onChange={(e) => setForm({ ...form, startupGreetingTemplate: e.target.value })}
            className="w-full hud-input rounded-lg px-3 py-2 text-xs"
          />
        </label>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <span className="text-[#0A0A0A] font-medium">Auto-approve reversible tools</span>
            <input
              type="checkbox"
              checked={Boolean(form.autoApproveReversible)}
              onChange={(e) => setForm({ ...form, autoApproveReversible: e.target.checked })}
              className="accent-black"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-black/12 text-xs">
            <span className="text-[#0A0A0A] font-medium">Confirm sensitive actions</span>
            <input
              type="checkbox"
              checked={Boolean(form.confirmSensitive)}
              onChange={(e) => setForm({ ...form, confirmSensitive: e.target.checked })}
              className="accent-black"
            />
          </label>

          <label className="flex items-center justify-between p-3 rounded-lg bg-[#FAFAFA] border border-[#DC2626]/40 text-xs">
            <span className="text-[#B91C1C] font-medium">Confirm destructive (Locked)</span>
            <input type="checkbox" checked disabled className="accent-[#DC2626] opacity-70" />
          </label>
        </div>
      </section>
    </form>
  );
}
