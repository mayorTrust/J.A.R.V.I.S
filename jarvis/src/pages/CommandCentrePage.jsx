import { useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Volume2,
  VolumeX,
  Square,
  ShieldAlert,
  Check,
  X,
  FolderSearch,
  Terminal,
  Cpu,
  BellPlus,
  Sparkles,
  AppWindow,
} from 'lucide-react';
import { AiCoreVisualizer } from '../components/AiCoreVisualizer.jsx';
import { api, formatBytes } from '../utils/api.js';

export function CommandCentrePage({
  health,
  telemetry,
  messages,
  pendingConfirmations,
  activityLogs,
  isProcessing,
  voice,
  autoSpeak,
  onToggleAutoSpeak,
  onSendMessage,
  onResolveConfirmation,
  onQuickPrompt,
  onNavigate,
  onOpenApp,
}) {
  const [input, setInput] = useState('');
  const [selectedApp, setSelectedApp] = useState('vscode');
  const [showAppLauncher, setShowAppLauncher] = useState(false);
  const [appLaunchMsg, setAppLaunchMsg] = useState('');
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pendingConfirmations, isProcessing]);

  const coreState = isProcessing
    ? 'processing'
    : voice.isListening
      ? 'listening'
      : voice.isSpeaking
        ? 'speaking'
        : health && !health.internetOnline
          ? 'offline'
          : 'idle';

  const handleSubmit = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || isProcessing) return;
    setInput('');
    onSendMessage(text);
  };

  const handleQuickAppLaunch = async () => {
    const res = await onOpenApp(selectedApp);
    if (res?.ok) {
      setAppLaunchMsg(`Launched ${selectedApp}`);
    } else {
      setAppLaunchMsg(res?.error || `Could not launch ${selectedApp}`);
    }
  };

  const quickCommands = [
    {
      label: 'System Diagnostics',
      icon: Cpu,
      action: () => onQuickPrompt('Run full system diagnostics and report CPU, memory, storage, and connectivity status.'),
    },
    {
      label: 'Search Files',
      icon: FolderSearch,
      action: () => onNavigate('files'),
    },
    {
      label: 'Start Coding Session',
      icon: Terminal,
      action: () => onNavigate('dev'),
    },
    {
      label: 'Organize Workspace',
      icon: Sparkles,
      action: () => onQuickPrompt('Inspect the workspace files and suggest a clean organization plan without modifying files yet.'),
    },
    {
      label: 'Create Reminder',
      icon: BellPlus,
      action: () => onQuickPrompt('Create a reminder for me to review today’s development milestones at 17:00.'),
    },
    {
      label: 'Open Application',
      icon: AppWindow,
      action: () => setShowAppLauncher((prev) => !prev),
    },
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 Columns: Central AI Core + Conversation Panel */}
      <section className="lg:col-span-7 flex flex-col border border-[#D6D6D6]/10 bg-[#171512] rounded-xl overflow-hidden">
        {/* Core Header + Voice Controls */}
        <div className="px-6 pt-5 pb-4 border-b border-[#D6D6D6]/10">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-lg font-semibold text-[#D6D6D6]">Command Centre</h1>
              <p className="text-xs text-[#9B9A98] mt-0.5">
                {health?.greeting || 'Initializing J.A.R.V.I.S. core services...'}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleAutoSpeak}
                className="px-3 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#211D17] flex items-center gap-1.5 whitespace-nowrap"
                title="Toggle spoken voice responses"
              >
                {autoSpeak ? <Volume2 className="w-3.5 h-3.5 text-[#9F654F]" /> : <VolumeX className="w-3.5 h-3.5 text-[#9B9A98]" />}
                <span>{autoSpeak ? 'Voice On' : 'Muted'}</span>
              </button>

              {voice.isSpeaking && (
                <button
                  type="button"
                  onClick={voice.stopSpeaking}
                  className="px-3 py-1.5 text-xs rounded-md bg-[#49382B] text-[#D6D6D6] hover:bg-[#574C32] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Square className="w-3 h-3" />
                  <span>Stop Speaking</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => (voice.isListening ? voice.stopListening() : voice.startListening(false))}
                className={`px-3.5 py-1.5 text-xs font-medium rounded-md flex items-center gap-1.5 whitespace-nowrap transition-colors ${
                  voice.isListening
                    ? 'bg-[#9F654F] text-[#11100D]'
                    : 'border border-[#9F654F]/50 text-[#D6D6D6] hover:bg-[#9F654F]/15'
                }`}
              >
                {voice.isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5 text-[#9F654F]" />}
                <span>{voice.isListening ? 'Stop Mic' : 'Speak'}</span>
              </button>
            </div>
          </div>

          <AiCoreVisualizer
            state={coreState}
            audioLevel={voice.audioLevel}
            internetOnline={health?.internetOnline !== false}
          />

          {(voice.interimTranscript || voice.voiceError) && (
            <div className="mt-2 px-3 py-2 rounded-md bg-[#11100D] border border-[#D6D6D6]/10 text-xs">
              {voice.voiceError ? (
                <span className="text-[#9F654F]">{voice.voiceError}</span>
              ) : (
                <span className="text-[#9B9A98]">Hearing: &ldquo;{voice.interimTranscript}&rdquo;</span>
              )}
            </div>
          )}
        </div>

        {/* Conversation Stream */}
        <div className="flex-1 min-h-[340px] max-h-[460px] overflow-y-auto px-6 py-4 space-y-4">
          {messages.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-sm text-[#D6D6D6]">Awaiting your instructions, Sir.</p>
              <p className="text-xs text-[#9B9A98] max-w-md mx-auto">
                Ask me to inspect system telemetry, search workspace files, manage reminders, review code, or launch authorized applications.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div className="flex items-center gap-2 text-[11px] font-mono text-[#9B9A98] mb-1">
                  <span>{msg.role === 'user' ? 'Sir' : 'J.A.R.V.I.S.'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <div
                  className={`max-w-[90%] rounded-lg px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#211D17] text-[#D6D6D6] border border-[#9F654F]/30'
                      : 'bg-[#11100D] text-[#D6D6D6] border border-[#D6D6D6]/10'
                  }`}
                >
                  {msg.content}

                  {Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-[#D6D6D6]/10 space-y-1">
                      {msg.tool_calls.map((tc, i) => (
                        <div key={i} className="flex items-center justify-between gap-4 text-[11px] font-mono text-[#9B9A98]">
                          <span className="truncate">{tc.summary || tc.name}</span>
                          <span className="shrink-0">
                            {tc.tier} · {tc.ok ? 'Verified' : 'Failed'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {/* Pending Sensitive / Destructive Authorization Requests */}
          {pendingConfirmations.map((conf) => (
            <div
              key={conf.id}
              className="rounded-lg border border-[#9F654F]/60 bg-[#1E1915] p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-[#9F654F] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="text-xs font-mono text-[#9F654F]">
                    Authorization Required · {conf.tier}
                  </p>
                  <p className="text-sm text-[#D6D6D6]">{conf.summary}</p>
                  <pre className="text-[11px] font-mono text-[#9B9A98] overflow-x-auto pt-1">
                    {JSON.stringify(conf.args, null, 2)}
                  </pre>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onResolveConfirmation(conf.id, true)}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#9F654F] text-[#11100D] hover:bg-[#B2765F] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Approve & Execute</span>
                </button>
                <button
                  type="button"
                  onClick={() => onResolveConfirmation(conf.id, false)}
                  className="px-3.5 py-1.5 text-xs font-medium rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#26221C] flex items-center gap-1.5 whitespace-nowrap"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Decline</span>
                </button>
              </div>
            </div>
          ))}

          {isProcessing && (
            <div className="text-xs font-mono text-[#9B9A98] py-1">
              J.A.R.V.I.S. is processing your request...
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Input Composer */}
        <form onSubmit={handleSubmit} className="p-4 border-t border-[#D6D6D6]/10 bg-[#14120F] flex items-center gap-3">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Speak or type a command for J.A.R.V.I.S..."
            className="flex-1 bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-4 py-2.5 text-sm text-[#D6D6D6] placeholder:text-[#9B9A98]/60 focus:outline-none focus:border-[#9F654F]"
          />
          {isProcessing && (
            <button
              type="button"
              onClick={() => api.coreInterrupt('stop-button')}
              className="px-4 py-2.5 rounded-lg border border-[#9F654F] text-[#9F654F] text-xs font-medium hover:bg-[#9F654F]/10 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Square className="w-3.5 h-3.5" />
              <span>Stop</span>
            </button>
          )}
          <button
            type="submit"
            disabled={isProcessing || !input.trim()}
            className="px-4 py-2.5 rounded-lg bg-[#9F654F] text-[#11100D] text-xs font-medium hover:bg-[#B2765F] disabled:opacity-40 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>
      </section>

      {/* Right 5 Columns: System Status + Quick Commands + Activity Monitor */}
      <div className="lg:col-span-5 space-y-6">
        {/* System Status */}
        <section className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#D6D6D6]">System Status</h2>
            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="text-xs text-[#9F654F] hover:underline whitespace-nowrap"
            >
              Full Telemetry
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-1">
            <div className="py-2 border-b border-[#D6D6D6]/10">
              <p className="text-xs text-[#9B9A98]">CPU Load</p>
              <p className="text-lg font-mono tabular-nums text-[#D6D6D6] mt-0.5">
                {telemetry ? `${telemetry.cpu.loadPercent}%` : '—'}
              </p>
            </div>
            <div className="py-2 border-b border-[#D6D6D6]/10">
              <p className="text-xs text-[#9B9A98]">Memory Used</p>
              <p className="text-lg font-mono tabular-nums text-[#D6D6D6] mt-0.5">
                {telemetry ? `${telemetry.memory.usedPercent}%` : '—'}
              </p>
            </div>
            <div className="py-2 border-b border-[#D6D6D6]/10">
              <p className="text-xs text-[#9B9A98]">Primary Storage</p>
              <p className="text-sm font-mono tabular-nums text-[#D6D6D6] mt-1">
                {telemetry ? `${formatBytes(telemetry.storage.usedBytes)} / ${formatBytes(telemetry.storage.totalBytes)}` : '—'}
              </p>
            </div>
            <div className="py-2 border-b border-[#D6D6D6]/10">
              <p className="text-xs text-[#9B9A98]">Power Supply</p>
              <p className="text-sm font-mono tabular-nums text-[#D6D6D6] mt-1">
                {telemetry
                  ? telemetry.battery.hasBattery
                    ? `${telemetry.battery.percent}% · ${telemetry.battery.isCharging ? 'Charging' : 'Battery'}`
                    : 'AC Power'
                  : '—'}
              </p>
            </div>
            <div className="py-1">
              <p className="text-xs text-[#9B9A98]">Internet</p>
              <p className="text-sm text-[#D6D6D6] mt-0.5">
                {telemetry?.network?.online ? 'Connected' : 'Disconnected'}
              </p>
            </div>
            <div className="py-1">
              <p className="text-xs text-[#9B9A98]">Active Processes</p>
              <p className="text-sm font-mono tabular-nums text-[#D6D6D6] mt-0.5">
                {telemetry ? telemetry.processes.total : '—'}
              </p>
            </div>
          </div>
        </section>

        {/* Quick Commands */}
        <section className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#D6D6D6]">Quick Commands</h2>
          <div className="grid grid-cols-2 gap-2.5">
            {quickCommands.map((cmd) => {
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.label}
                  type="button"
                  onClick={cmd.action}
                  className="flex items-center gap-2.5 px-3 py-2.5 text-left text-xs font-medium rounded-lg border border-[#D6D6D6]/10 bg-[#11100D] text-[#D6D6D6] hover:border-[#9F654F]/50 hover:bg-[#1E1B16] transition-colors whitespace-nowrap"
                >
                  <Icon className="w-3.5 h-3.5 text-[#9F654F] shrink-0" />
                  <span className="truncate">{cmd.label}</span>
                </button>
              );
            })}
          </div>

          {showAppLauncher && (
            <div className="pt-2 border-t border-[#D6D6D6]/10 flex items-center gap-2">
              <select
                value={selectedApp}
                onChange={(e) => setSelectedApp(e.target.value)}
                className="flex-1 bg-[#11100D] border border-[#D6D6D6]/15 rounded-md px-3 py-1.5 text-xs text-[#D6D6D6]"
              >
                <option value="vscode">Visual Studio Code</option>
                <option value="terminal">Windows Terminal</option>
                <option value="powershell">PowerShell</option>
                <option value="edge">Microsoft Edge</option>
                <option value="chrome">Google Chrome</option>
                <option value="explorer">File Explorer</option>
                <option value="notepad">Notepad</option>
              </select>
              <button
                type="button"
                onClick={handleQuickAppLaunch}
                className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#9F654F] text-[#11100D] hover:bg-[#B2765F] whitespace-nowrap"
              >
                Launch
              </button>
            </div>
          )}
          {appLaunchMsg && <p className="text-xs text-[#9B9A98]">{appLaunchMsg}</p>}
        </section>

        {/* Recent Activity Monitor */}
        <section className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#D6D6D6]">Activity Monitor</h2>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="text-xs text-[#9F654F] hover:underline whitespace-nowrap"
            >
              View Audit Log
            </button>
          </div>
          <div className="divide-y divide-[#D6D6D6]/10 max-h-60 overflow-y-auto">
            {activityLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2.5 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[#D6D6D6] truncate">{log.action}</p>
                  <p className="text-[11px] font-mono text-[#9B9A98] mt-0.5 truncate">
                    {log.category} · {log.tier} · {log.status}
                  </p>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[#9B9A98] shrink-0">
                  {new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
            {activityLogs.length === 0 && (
              <p className="text-xs text-[#9B9A98] py-4">No activity recorded yet.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
