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
  Cpu,
  Globe,
  Sparkles,
  AppWindow,
  Radar,
  Brain,
  ChevronDown,
  ChevronRight,
  RefreshCw,
  OctagonX,
} from 'lucide-react';
import { AiCoreVisualizer } from '../components/AiCoreVisualizer.jsx';
import { formatBytes } from '../utils/api.js';

export function CommandCentrePage({
  health,
  telemetry,
  messages,
  pendingConfirmations,
  activityLogs,
  mindThoughts = [],
  liveTrace = [],
  coreState = 'idle',
  isProcessing,
  voice,
  autoSpeak,
  onToggleAutoSpeak,
  onSendMessage,
  onResolveConfirmation,
  onQuickPrompt,
  onNavigate,
  onOpenApp,
  onInterrupt,
  onReflectNow,
  onDismissThought,
}) {
  const [input, setInput] = useState('');
  const [selectedApp, setSelectedApp] = useState('vscode');
  const [showAppLauncher, setShowAppLauncher] = useState(false);
  const [appLaunchMsg, setAppLaunchMsg] = useState('');
  const [expandedTraces, setExpandedTraces] = useState({});
  const [reflecting, setReflecting] = useState(false);
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, pendingConfirmations, isProcessing, liveTrace]);

  const handleSubmit = (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text) return;
    setInput('');
    onSendMessage(text);
  };

  const handleQuickAppLaunch = async () => {
    const res = await onOpenApp(selectedApp);
    if (res?.ok) {
      setAppLaunchMsg(`Dispatched launcher: ${selectedApp}`);
    } else {
      setAppLaunchMsg(res?.error || `Could not launch ${selectedApp}`);
    }
  };

  const handleReflect = async () => {
    setReflecting(true);
    await onReflectNow?.();
    setReflecting(false);
  };

  const quickDirectives = [
    {
      label: 'Full PC Dossier',
      icon: Radar,
      action: () => onQuickPrompt('Tell me everything you know about my PC right now: hardware, GPU, storage, apps, and indexed files.'),
    },
    {
      label: 'System Diagnostics',
      icon: Cpu,
      action: () => onQuickPrompt('Run full system diagnostics and report CPU, memory, storage, top processes, and network status.'),
    },
    {
      label: 'Search Web (Google)',
      icon: Globe,
      action: () => setInput('Search Google for '),
    },
    {
      label: 'Scan PC Knowledge',
      icon: Sparkles,
      action: () => onQuickPrompt('Scan my PC and refresh the PC Knowledge Matrix.'),
    },
    {
      label: 'Locate Files',
      icon: FolderSearch,
      action: () => onNavigate('cortex'),
    },
    {
      label: 'Launch Application',
      icon: AppWindow,
      action: () => setShowAppLauncher((prev) => !prev),
    },
  ];

  const latestTraceText = liveTrace.length ? liveTrace[liveTrace.length - 1].detail : '';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left 7 Columns: 3D Neural Core + Conversation Stream */}
      <section className="lg:col-span-7 flex flex-col hud-panel rounded-xl overflow-hidden">
        {/* Core Header + Voice Controls */}
        <div className="px-5 pt-4 pb-4 border-b border-black/10">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3.5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="font-hud text-sm sm:text-base font-bold tracking-[0.18em] text-black">
                  COMMAND BRIDGE
                </h1>
                <span className="px-2 py-0.5 rounded bg-black text-white font-mono text-[10px]">
                  {health?.model || 'NEURAL CORE'}
                </span>
              </div>
              <p className="text-xs text-[#525252] mt-1 line-clamp-2">
                {health?.greeting || 'Calibrating J.A.R.V.I.S. Mark VII neural matrix...'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleAutoSpeak}
                className="hud-btn-ghost px-2.5 py-1.5 text-xs rounded-md flex items-center gap-1.5 whitespace-nowrap"
                title="Toggle automatic spoken responses"
              >
                {autoSpeak ? (
                  <Volume2 className="w-3.5 h-3.5 text-black" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-[#737373]" />
                )}
                <span>{autoSpeak ? 'Vocal On' : 'Muted'}</span>
              </button>

              <button
                type="button"
                onClick={voice.toggleHandsFree}
                className={`px-2.5 py-1.5 text-xs font-mono rounded-md border flex items-center gap-1.5 whitespace-nowrap transition-all ${
                  voice.handsFree
                    ? 'border-black bg-black text-white'
                    : 'hud-btn-ghost'
                }`}
                title="Continuous hands-free conversation (pauses automatically while J.A.R.V.I.S. speaks)"
              >
                <span className={`w-1.5 h-1.5 rounded-full ${voice.handsFree ? 'bg-white hud-pulse-dot' : 'bg-[#737373]'}`} />
                <span>Hands-Free</span>
              </button>

              {voice.isSpeaking && (
                <button
                  type="button"
                  onClick={voice.stopSpeaking}
                  className="px-2.5 py-1.5 text-xs rounded-md border border-black bg-[#F5F5F5] text-black hover:bg-black hover:text-white flex items-center gap-1.5 transition-colors"
                >
                  <Square className="w-3 h-3" />
                  <span>Silence</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => (voice.isListening ? voice.stopListening() : voice.startListening())}
                className={`px-3 py-1.5 text-xs font-mono uppercase tracking-wider rounded-md flex items-center gap-1.5 whitespace-nowrap transition-all ${
                  voice.isListening
                    ? 'bg-white text-black font-bold border-2 border-black shadow-sm'
                    : 'hud-btn-primary'
                }`}
                title="Speak to J.A.R.V.I.S. (Shortcut: Alt+J)"
              >
                {voice.isListening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                <span>{voice.isListening ? 'Stop Mic' : voice.isTranscribing ? 'Decoding...' : 'Speak'}</span>
              </button>
            </div>
          </div>

          <AiCoreVisualizer
            state={coreState}
            audioLevel={voice.audioLevel}
            internetOnline={health?.internetOnline !== false}
            liveTraceText={latestTraceText}
            cpuLoad={telemetry?.cpu?.loadPercent || 0}
            memLoad={telemetry?.memory?.usedPercent || 0}
          />

          {(voice.isListening || voice.isTranscribing || voice.interimTranscript || voice.voiceError) && (
            <div className="mt-3 px-3.5 py-2.5 rounded-lg bg-[#FAFAFA] border border-black/20 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                {(voice.isListening || voice.isSpeaking) && (
                  <div className="flex items-end gap-0.5 h-4 shrink-0" aria-hidden="true">
                    {[0.4, 0.75, 1, 0.85, 0.6, 0.95, 0.7, 0.5].map((mult, idx) => (
                      <span
                        key={idx}
                        className="w-1 rounded-full bg-black transition-all duration-75"
                        style={{
                          height: `${Math.max(20, Math.min(100, (0.18 + voice.audioLevel * mult) * 100))}%`,
                        }}
                      />
                    ))}
                  </div>
                )}
                {voice.voiceError ? (
                  <span className="text-[#DC2626]">{voice.voiceError}</span>
                ) : voice.isTranscribing ? (
                  <span className="text-black font-semibold">NEURAL STT ▸ Transcribing voice command...</span>
                ) : voice.interimTranscript ? (
                  <span className="text-black truncate">
                    HEARING ({voice.activeSttMode.toUpperCase()}) ▸ &ldquo;{voice.interimTranscript}&rdquo;
                  </span>
                ) : (
                  <span className="text-black">
                    MIC LIVE ({voice.activeSttMode.toUpperCase()}) ▸ Speak clearly, Sir...
                  </span>
                )}
              </div>

              {voice.neuralMicSupported && !voice.isListening && !voice.isTranscribing && (
                <button
                  type="button"
                  onClick={voice.startNeuralRecording}
                  className="text-[10px] text-black font-semibold hover:underline uppercase shrink-0"
                >
                  Try Neural Mic
                </button>
              )}
            </div>
          )}
        </div>

        {/* Conversation Stream */}
        <div className="flex-1 min-h-[320px] max-h-[460px] overflow-y-auto px-5 py-4 space-y-4 bg-[#FAFAFA]">
          {messages.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <div className="w-12 h-12 rounded-full border-2 border-black bg-white mx-auto flex items-center justify-center">
                <Brain className="w-5 h-5 text-black" />
              </div>
              <p className="font-hud text-xs tracking-[0.2em] text-black font-semibold">
                AWAITING DIRECTIVES, SIR
              </p>
              <p className="text-xs text-[#525252] max-w-md mx-auto leading-relaxed">
                Tell me to search Google or YouTube, open any website, locate any file on your PC, inspect hardware or clipboard, launch applications, or reason through complex problems.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const hasTrace = Array.isArray(msg.reasoning_trace) && msg.reasoning_trace.length > 0;
              const traceOpen = Boolean(expandedTraces[msg.id]);

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 text-[10px] font-mono text-[#737373] mb-1 uppercase tracking-wider">
                    <span className="text-black font-semibold">
                      {msg.role === 'user' ? 'SIR' : 'J.A.R.V.I.S.'}
                    </span>
                    <span aria-hidden="true">//</span>
                    <span className="tabular-nums">
                      {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                    {msg.role === 'assistant' && msg.content && (
                      <button
                        type="button"
                        onClick={() => voice.speak(msg.content)}
                        className="ml-1 text-[#737373] hover:text-black transition-colors"
                        title="Speak this response aloud"
                      >
                        <Volume2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div
                    className={`max-w-[92%] rounded-xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-black text-white border border-black shadow-sm'
                        : 'bg-white text-[#0A0A0A] border border-black/14 shadow-[0_2px_10px_-6px_rgba(0,0,0,0.12)]'
                    }`}
                  >
                    {/* Expandable Neural Reasoning Trace */}
                    {hasTrace && (
                      <div className="mb-2.5 pb-2 border-b border-black/10">
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTraces((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                          }
                          className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-black font-semibold hover:underline"
                        >
                          {traceOpen ? (
                            <ChevronDown className="w-3 h-3" />
                          ) : (
                            <ChevronRight className="w-3 h-3" />
                          )}
                          <span>Neural Reasoning Trace ({msg.reasoning_trace.length} steps)</span>
                        </button>
                        {traceOpen && (
                          <div className="mt-2 space-y-1 pl-3 border-l-2 border-black/30">
                            {msg.reasoning_trace.map((step, idx) => (
                              <div key={idx} className="text-[11px] font-mono text-[#404040]">
                                <span className="text-black font-semibold uppercase">[{step.phase}]</span>{' '}
                                <span>{step.detail}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {msg.content}

                    {Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0 && (
                      <div className="mt-3 pt-2.5 border-t border-black/10 space-y-1">
                        {msg.tool_calls.map((tc, i) => (
                          <div
                            key={i}
                            className="flex items-center justify-between gap-4 text-[10px] font-mono text-[#525252]"
                          >
                            <span className="truncate">▸ {tc.summary || tc.name}</span>
                            <span
                              className={`shrink-0 uppercase font-semibold ${
                                tc.ok ? 'text-black' : 'text-[#DC2626]'
                              }`}
                            >
                              {tc.tier} · {tc.ok ? 'VERIFIED' : 'FAILED'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}

          {/* Pending Authorization Gates */}
          {pendingConfirmations.map((conf) => (
            <div
              key={conf.id}
              className="rounded-xl hud-panel hud-panel-amber p-4 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-black shrink-0 mt-0.5" />
                <div className="space-y-1 min-w-0 flex-1">
                  <p className="text-[11px] font-hud tracking-wider text-black font-bold uppercase">
                    AUTHORIZATION GATE // {conf.tier}
                  </p>
                  <p className="text-sm text-[#0A0A0A]">{conf.summary}</p>
                  <pre className="text-[11px] font-mono text-[#262626] bg-white p-2.5 rounded border border-black/15 overflow-x-auto">
                    {JSON.stringify(conf.args, null, 2)}
                  </pre>
                </div>
              </div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onResolveConfirmation(conf.id, true)}
                  className="hud-btn-primary px-3.5 py-1.5 text-xs font-mono uppercase rounded-md flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Authorize</span>
                </button>
                <button
                  type="button"
                  onClick={() => onResolveConfirmation(conf.id, false)}
                  className="hud-btn-ghost px-3.5 py-1.5 text-xs font-mono uppercase rounded-md flex items-center gap-1.5"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Deny</span>
                </button>
              </div>
            </div>
          ))}

          {/* Live Cognitive Stream while Processing */}
          {isProcessing && (
            <div className="rounded-lg border border-black bg-white p-3 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-mono uppercase tracking-wider text-black font-semibold flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-black hud-pulse-dot" />
                  J.A.R.V.I.S. Neural Cortex Active...
                </span>
                <button
                  type="button"
                  onClick={onInterrupt}
                  className="text-[10px] font-mono text-[#DC2626] hover:underline flex items-center gap-1"
                >
                  <OctagonX className="w-3 h-3" />
                  <span>INTERRUPT</span>
                </button>
              </div>
              {liveTrace.map((t) => (
                <div key={t.id} className="text-[11px] font-mono text-[#404040] pl-4">
                  <span className="text-black font-semibold">[{t.phase}]</span> {t.detail}
                </div>
              ))}
            </div>
          )}
          <div ref={chatEndRef} />
        </div>

        {/* Directive Input Composer */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 border-t border-black/10 bg-white flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Issue a directive (e.g. 'Search Google for quantum chips', 'What is on my PC?')..."
            className="flex-1 hud-input rounded-lg px-4 py-2.5 text-sm"
          />
          <button
            type="submit"
            disabled={!input.trim()}
            className="hud-btn-primary px-4 py-2.5 rounded-lg text-xs font-mono uppercase tracking-wider disabled:opacity-35 flex items-center gap-1.5 shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Transmit</span>
          </button>
        </form>
      </section>

      {/* Right 5 Columns: Autonomous Mind Feed + Live Telemetry + Tactical Directives + Audit */}
      <div className="lg:col-span-5 space-y-5">
        {/* Autonomous Mind Feed */}
        <section className="hud-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Brain className="w-4 h-4 text-black" />
              <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
                Autonomous Mind
              </h2>
            </div>
            <button
              type="button"
              disabled={reflecting}
              onClick={handleReflect}
              className="hud-btn-ghost px-2.5 py-1 text-[10px] font-mono uppercase rounded flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3 h-3 text-black ${reflecting ? 'animate-spin' : ''}`} />
              <span>{reflecting ? 'Thinking...' : 'Reflect Now'}</span>
            </button>
          </div>

          <div className="space-y-2.5 max-h-52 overflow-y-auto pr-1">
            {mindThoughts.slice(0, 4).map((thought) => (
              <div
                key={thought.id}
                className={`p-3 rounded-lg border text-xs space-y-1 ${
                  thought.kind === 'alert'
                    ? 'bg-[#F5F5F5] border-black'
                    : 'bg-[#FAFAFA] border-black/12'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-black font-semibold">
                    [{thought.kind}] {thought.title}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDismissThought?.(thought.id)}
                    className="text-[#737373] hover:text-black"
                    title="Dismiss thought"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <p className="text-[#262626] leading-relaxed">{thought.content}</p>
              </div>
            ))}
            {mindThoughts.length === 0 && (
              <p className="text-xs text-[#737373] py-2 font-mono">
                Subconscious observer standing by. Click &ldquo;Reflect Now&rdquo; to trigger autonomous synthesis.
              </p>
            )}
          </div>
        </section>

        {/* System Status Matrix */}
        <section className="hud-panel rounded-xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
              Host Telemetry
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('system')}
              className="text-[11px] font-mono text-black font-semibold hover:underline"
            >
              FULL MATRIX ▸
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="p-2.5 rounded-lg bg-[#FAFAFA] border border-black/10">
              <p className="text-[10px] font-mono uppercase text-[#737373]">CPU Load</p>
              <p className="text-xl font-mono font-semibold tabular-nums text-black mt-0.5">
                {telemetry ? `${telemetry.cpu.loadPercent}%` : '—'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#FAFAFA] border border-black/10">
              <p className="text-[10px] font-mono uppercase text-[#737373]">Memory</p>
              <p className="text-xl font-mono font-semibold tabular-nums text-black mt-0.5">
                {telemetry ? `${telemetry.memory.usedPercent}%` : '—'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#FAFAFA] border border-black/10">
              <p className="text-[10px] font-mono uppercase text-[#737373]">Storage</p>
              <p className="text-xs font-mono tabular-nums text-[#0A0A0A] mt-1">
                {telemetry
                  ? `${formatBytes(telemetry.storage.usedBytes)} / ${formatBytes(telemetry.storage.totalBytes)}`
                  : '—'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-[#FAFAFA] border border-black/10">
              <p className="text-[10px] font-mono uppercase text-[#737373]">PC Knowledge</p>
              <p className="text-xs font-mono tabular-nums text-black font-medium mt-1">
                {health ? `${health.pcIndexedFiles} files · ${health.pcInstalledApps} apps` : 'Scanning...'}
              </p>
            </div>
          </div>
        </section>

        {/* Tactical Directives */}
        <section className="hud-panel rounded-xl p-5 space-y-3">
          <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
            Tactical Directives
          </h2>
          <div className="grid grid-cols-2 gap-2">
            {quickDirectives.map((cmd) => {
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.label}
                  type="button"
                  onClick={cmd.action}
                  className="hud-btn-ghost flex items-center gap-2 px-3 py-2.5 text-left text-xs font-medium rounded-lg whitespace-nowrap"
                >
                  <Icon className="w-3.5 h-3.5 text-black shrink-0" />
                  <span className="truncate">{cmd.label}</span>
                </button>
              );
            })}
          </div>

          {showAppLauncher && (
            <div className="pt-2.5 border-t border-black/10 flex items-center gap-2">
              <select
                value={selectedApp}
                onChange={(e) => setSelectedApp(e.target.value)}
                className="flex-1 hud-input rounded-md px-2.5 py-1.5 text-xs"
              >
                <option value="vscode">Visual Studio Code</option>
                <option value="chrome">Google Chrome</option>
                <option value="edge">Microsoft Edge</option>
                <option value="firefox">Mozilla Firefox</option>
                <option value="terminal">Windows Terminal</option>
                <option value="powershell">PowerShell</option>
                <option value="explorer">File Explorer</option>
                <option value="spotify">Spotify</option>
                <option value="discord">Discord</option>
                <option value="taskmgr">Task Manager</option>
              </select>
              <button
                type="button"
                onClick={handleQuickAppLaunch}
                className="hud-btn-primary px-3 py-1.5 text-xs font-mono uppercase rounded-md"
              >
                Launch
              </button>
            </div>
          )}
          {appLaunchMsg && <p className="text-[11px] font-mono text-black">{appLaunchMsg}</p>}
        </section>

        {/* Recent Audit Stream */}
        <section className="hud-panel rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
              Execution Feed
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('activity')}
              className="text-[11px] font-mono text-black font-semibold hover:underline"
            >
              LEDGER ▸
            </button>
          </div>
          <div className="divide-y divide-black/10 max-h-52 overflow-y-auto">
            {activityLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="py-2 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs text-[#0A0A0A] truncate">{log.action}</p>
                  <p className="text-[10px] font-mono text-[#737373] mt-0.5 truncate uppercase">
                    {log.category} · {log.tier} · {log.status}
                  </p>
                </div>
                <span className="text-[10px] font-mono tabular-nums text-[#737373] shrink-0">
                  {new Date(log.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
            {activityLogs.length === 0 && (
              <p className="text-xs font-mono text-[#737373] py-3">No events logged yet.</p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
