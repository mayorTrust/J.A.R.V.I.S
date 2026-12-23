import { useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar, NAV_ITEMS } from './components/Sidebar.jsx';
import { TopBar } from './components/TopBar.jsx';
import { CommandPalette } from './components/CommandPalette.jsx';
import { CommandCentrePage } from './pages/CommandCentrePage.jsx';
import { PcCortexPage } from './pages/PcCortexPage.jsx';
import { SystemMonitorPage } from './pages/SystemMonitorPage.jsx';
import { FileExplorerPage } from './pages/FileExplorerPage.jsx';
import { DevStudioPage } from './pages/DevStudioPage.jsx';
import { AutomationLabPage } from './pages/AutomationLabPage.jsx';
import { MemoryCentrePage } from './pages/MemoryCentrePage.jsx';
import { ActivityLogPage } from './pages/ActivityLogPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { useJarvisVoice } from './voice/useJarvisVoice.js';
import { api } from './utils/api.js';
import { hudAudio } from './utils/hudAudio.js';

export default function App() {
  const [activePage, setActivePage] = useState('command');
  const [health, setHealth] = useState(null);
  const [telemetry, setTelemetry] = useState(null);
  const [telemetryHistory, setTelemetryHistory] = useState([]);
  const [settings, setSettings] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState('');
  const [messages, setMessages] = useState([]);
  const [pendingConfirmations, setPendingConfirmations] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);
  const [mindThoughts, setMindThoughts] = useState([]);
  const [coreState, setCoreState] = useState('idle');
  const [liveTrace, setLiveTrace] = useState([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [hudSound, setHudSound] = useState(true);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [bannerEvent, setBannerEvent] = useState(null);

  const greetingSpokenRef = useRef(false);
  const sendMessageRef = useRef(null);
  const hudSoundRef = useRef(true);
  const voiceRef = useRef(null);

  useEffect(() => {
    hudSoundRef.current = hudSound;
  }, [hudSound]);

  const voice = useJarvisVoice({
    settings,
    onTranscriptReady: (spokenText) => {
      sendMessageRef.current?.(spokenText);
    },
  });

  useEffect(() => {
    voiceRef.current = voice;
  }, [voice]);

  const refreshHealth = useCallback(async () => {
    const res = await api.getHealth();
    if (res.ok) setHealth(res);
    return res;
  }, []);

  const refreshTelemetry = useCallback(async () => {
    const res = await api.getTelemetry();
    if (res.ok && res.telemetry) {
      setTelemetry(res.telemetry);
      setTelemetryHistory((prev) => [
        ...prev.slice(-29),
        {
          cpu: res.telemetry.cpu.loadPercent,
          mem: res.telemetry.memory.usedPercent,
        },
      ]);
    }
  }, []);

  const refreshActivity = useCallback(async () => {
    const res = await api.getActivity({ limit: 25 });
    if (res.ok) setActivityLogs(res.logs || []);
  }, []);

  const refreshThoughts = useCallback(async () => {
    const res = await api.listThoughts(20);
    if (res.ok) setMindThoughts(res.thoughts || []);
  }, []);

  const loadSession = useCallback(async (sessionId = '') => {
    const res = await api.getMessages(sessionId);
    if (res.ok && res.session) {
      setActiveSessionId(res.session.id);
      setMessages(res.messages || []);
      setPendingConfirmations(res.pendingConfirmations || []);
    }
  }, []);

  // Initial startup sequence
  useEffect(() => {
    async function boot() {
      const [hRes, sRes, sessRes] = await Promise.all([
        api.getHealth(),
        api.getSettings(),
        api.listSessions(),
      ]);
      if (hRes.ok) {
        setHealth(hRes);
        if (hRes.core?.state) setCoreState(hRes.core.state);
      }
      if (sRes.ok) {
        setSettings(sRes.settings);
        if (typeof sRes.settings?.hudSoundEffects === 'boolean') {
          setHudSound(sRes.settings.hudSoundEffects);
        }
      }
      if (sessRes.ok) setSessions(sessRes.sessions || []);

      await Promise.all([
        loadSession(''),
        refreshTelemetry(),
        refreshActivity(),
        refreshThoughts(),
      ]);

      if (
        hRes.ok &&
        sRes.ok &&
        sRes.settings?.startupGreetingEnabled &&
        !greetingSpokenRef.current
      ) {
        greetingSpokenRef.current = true;
        if (window.jarvisDesktop?.isElectron) {
          voice.speak(hRes.greeting);
        }
      }
    }
    boot();
  }, [loadSession, refreshActivity, refreshTelemetry, refreshThoughts]);

  // Global keyboard shortcuts: Ctrl+K (Palette) & Alt+J (Toggle Voice)
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        hudAudio.click(hudSoundRef.current);
      } else if (e.altKey && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        const v = voiceRef.current;
        if (!v) return;
        if (v.isListening) v.stopListening();
        else {
          hudAudio.wake(hudSoundRef.current);
          v.startListening();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Periodic telemetry polling
  useEffect(() => {
    const timer = setInterval(() => {
      refreshTelemetry();
    }, 5000);
    return () => clearInterval(timer);
  }, [refreshTelemetry]);

  // Server-Sent Events live stream (Core state, live thought traces, autonomous mind thoughts, PC scan, reminders)
  useEffect(() => {
    const source = new EventSource('/api/events');
    source.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === 'core-state') {
          const st = parsed.payload?.state || 'idle';
          setCoreState(st);
          if (st === 'idle') {
            setTimeout(() => setLiveTrace([]), 2400);
          }
        } else if (parsed.type === 'core-trace') {
          if (parsed.payload) {
            setLiveTrace((prev) => [...prev.slice(-7), parsed.payload]);
          }
        } else if (parsed.type === 'core-interrupt') {
          voiceRef.current?.stopSpeaking();
          setIsProcessing(false);
        } else if (parsed.type === 'mind-thought') {
          if (parsed.payload) {
            setMindThoughts((prev) => [parsed.payload, ...prev.filter((t) => t.id !== parsed.payload.id)].slice(0, 25));
          }
        } else if (parsed.type === 'pc-scan-status') {
          if (parsed.payload?.scanning === false) {
            refreshHealth();
          }
        } else if (parsed.type === 'confirmation-required') {
          hudAudio.alert(hudSoundRef.current);
        } else if (parsed.type === 'reminder-due') {
          const msg = `Reminder due, Sir: ${parsed.payload?.title}`;
          setBannerEvent(msg);
          hudAudio.alert(hudSoundRef.current);
          window.jarvisDesktop?.notify?.('J.A.R.V.I.S. Reminder', msg);
          if (autoSpeak) voiceRef.current?.speak(msg);
          refreshActivity();
        } else if (parsed.type === 'proactive-alert') {
          const msg = parsed.payload?.message;
          setBannerEvent(msg);
          hudAudio.alert(hudSoundRef.current);
          window.jarvisDesktop?.notify?.(parsed.payload?.title || 'J.A.R.V.I.S. Advisory', msg);
          refreshActivity();
        } else if (parsed.type === 'automation-ran' || parsed.type === 'memory-updated') {
          refreshActivity();
        }
      } catch {
        // ignore keepalive frames
      }
    };
    return () => source.close();
  }, [autoSpeak, refreshActivity, refreshHealth]);

  // Electron IPC bridges
  useEffect(() => {
    if (!window.jarvisDesktop) return undefined;
    const unsubVoice = window.jarvisDesktop.onToggleVoice(() => {
      setActivePage('command');
      api.callCore('hotkey');
      hudAudio.wake(hudSoundRef.current);
      const v = voiceRef.current;
      if (v?.isListening) v.stopListening();
      else v?.startListening();
    });
    const unsubNav = window.jarvisDesktop.onNavigate((page) => {
      if (page) setActivePage(page);
    });
    return () => {
      unsubVoice?.();
      unsubNav?.();
    };
  }, []);

  const handleInterrupt = useCallback(async () => {
    voiceRef.current?.stopSpeaking();
    voiceRef.current?.stopListening();
    await api.interruptCore('user-abort');
    setIsProcessing(false);
    setLiveTrace([]);
    hudAudio.alert(hudSoundRef.current);
  }, []);

  const handleSendMessage = useCallback(
    async (text) => {
      if (!text.trim()) return;
      hudAudio.transmit(hudSoundRef.current);
      const optimisticUser = {
        id: `temp-${Date.now()}`,
        role: 'user',
        content: text,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);
      setLiveTrace([]);
      setIsProcessing(true);

      const res = await api.sendMessage(activeSessionId, text);
      setIsProcessing(false);

      if (res.interrupted) {
        await loadSession(activeSessionId);
        return;
      }

      if (res.ok) {
        hudAudio.complete(hudSoundRef.current);
        setActiveSessionId(res.sessionId);
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== optimisticUser.id),
          res.userMessage,
          res.assistantMessage,
        ]);
        if (res.pendingConfirmation) {
          setPendingConfirmations((prev) => [res.pendingConfirmation, ...prev]);
          hudAudio.alert(hudSoundRef.current);
        }
        // If J.A.R.V.I.S. searched or navigated to a URL and delegated tab launch to UI, open it!
        if (Array.isArray(res.clientActions)) {
          for (const act of res.clientActions) {
            if (act.type === 'open_url' && act.url) {
              window.open(act.url, '_blank', 'noopener,noreferrer');
            }
          }
        }
        refreshActivity();
        refreshTelemetry();
        refreshThoughts();
        if (autoSpeak && res.assistantMessage?.content) {
          voiceRef.current?.speak(res.assistantMessage.content);
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: res.error || 'Unable to process directive.',
            created_at: new Date().toISOString(),
          },
        ]);
      }
    },
    [activeSessionId, autoSpeak, loadSession, refreshActivity, refreshTelemetry, refreshThoughts]
  );

  useEffect(() => {
    sendMessageRef.current = handleSendMessage;
  }, [handleSendMessage]);

  const handleQuickBrowserSearch = useCallback(
    async (query, engine = 'google') => {
      hudAudio.transmit(hudSoundRef.current);
      const res = await api.browserSearch(query, { engine, alsoResearch: false });
      if (res.ok) {
        const targetUrl = res.clientOpenUrl || res.url;
        if (!res.browserLaunch?.launched && targetUrl) {
          window.open(targetUrl, '_blank', 'noopener,noreferrer');
        }
        setBannerEvent(`Dispatched ${res.engine} search: "${query}"`);
        refreshActivity();
      }
    },
    [refreshActivity]
  );

  const handleResolveConfirmation = async (confirmationId, approved) => {
    setIsProcessing(true);
    const res = await api.confirmAction(confirmationId, approved);
    setIsProcessing(false);
    setPendingConfirmations((prev) => prev.filter((c) => c.id !== confirmationId));
    if (res.ok && res.assistantMessage) {
      hudAudio.complete(hudSoundRef.current);
      setMessages((prev) => [...prev, res.assistantMessage]);
      refreshActivity();
      refreshTelemetry();
      if (autoSpeak) voice.speak(res.assistantMessage.content);
    }
  };

  const handleNewSession = async () => {
    hudAudio.click(hudSoundRef.current);
    const res = await api.createSession(
      `Bridge ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
    );
    if (res.ok && res.session) {
      setSessions((prev) => [res.session, ...prev]);
      await loadSession(res.session.id);
      setActivePage('command');
    }
  };

  const handleSaveSettings = async (updates) => {
    const res = await api.updateSettings(updates);
    if (res.ok) {
      setSettings(res.settings);
      if (typeof res.settings?.hudSoundEffects === 'boolean') {
        setHudSound(res.settings.hudSoundEffects);
      }
      return res.settings;
    }
    return null;
  };

  const handleReflectNow = async () => {
    hudAudio.transmit(hudSoundRef.current);
    const res = await api.triggerReflection();
    if (res.ok && res.thoughts) {
      setMindThoughts(res.thoughts);
      hudAudio.complete(hudSoundRef.current);
    }
  };

  const handleDismissThought = async (id) => {
    await api.dismissThought(id);
    setMindThoughts((prev) => prev.filter((t) => t.id !== id));
  };

  const effectiveCoreState = isProcessing
    ? coreState === 'acting'
      ? 'acting'
      : 'thinking'
    : voice.isListening
      ? 'listening'
      : voice.isSpeaking
        ? 'speaking'
        : coreState;

  return (
    <div className="min-h-screen stark-bg text-[#0A0A0A] flex flex-col">
      <TopBar
        activePage={activePage}
        onNavigate={(p) => {
          hudAudio.click(hudSound);
          setActivePage(p);
        }}
        onNewSession={handleNewSession}
        telemetry={telemetry}
        coreState={effectiveCoreState}
        onInterrupt={handleInterrupt}
        onQuickBrowserSearch={(q) => handleQuickBrowserSearch(q, settings?.searchEngine || 'google')}
        onOpenPalette={() => {
          hudAudio.click(hudSound);
          setPaletteOpen(true);
        }}
        hudSound={hudSound}
        onToggleHudSound={() => setHudSound((prev) => !prev)}
      />

      {bannerEvent && (
        <div className="px-6 py-2 bg-[#FAFAFA] border-b border-black/15 flex items-center justify-between text-xs font-mono text-[#0A0A0A]">
          <span className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-black hud-pulse-dot" />
            <span>{bannerEvent}</span>
          </span>
          <button
            type="button"
            onClick={() => setBannerEvent(null)}
            className="text-black font-semibold hover:underline uppercase text-[11px]"
          >
            Acknowledge
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* Mobile Navigation Strip */}
        <nav className="lg:hidden flex items-center gap-1.5 overflow-x-auto px-4 py-2.5 border-b border-black/10 bg-white">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              className={`px-3 py-1.5 text-xs font-mono rounded-md whitespace-nowrap shrink-0 transition-colors ${
                activePage === item.id
                  ? 'bg-black text-white border border-black'
                  : 'text-[#525252] hover:text-black border border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <Sidebar
          activePage={activePage}
          onSelect={(p) => {
            hudAudio.click(hudSound);
            setActivePage(p);
          }}
          health={health}
          pendingCount={pendingConfirmations.length}
          thoughtsCount={mindThoughts.length}
        />

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-7 overflow-y-auto">
          <div className="max-w-7xl mx-auto">
            {activePage === 'command' && (
              <CommandCentrePage
                health={health}
                telemetry={telemetry}
                messages={messages}
                pendingConfirmations={pendingConfirmations}
                activityLogs={activityLogs}
                mindThoughts={mindThoughts}
                liveTrace={liveTrace}
                coreState={effectiveCoreState}
                isProcessing={isProcessing}
                voice={voice}
                autoSpeak={autoSpeak}
                onToggleAutoSpeak={() => setAutoSpeak((prev) => !prev)}
                onSendMessage={handleSendMessage}
                onResolveConfirmation={handleResolveConfirmation}
                onQuickPrompt={(prompt) => handleSendMessage(prompt)}
                onNavigate={setActivePage}
                onOpenApp={(appName) => api.launchApp(appName)}
                onInterrupt={handleInterrupt}
                onReflectNow={handleReflectNow}
                onDismissThought={handleDismissThought}
              />
            )}

            {activePage === 'cortex' && (
              <PcCortexPage
                onSendToJarvis={(prompt) => {
                  setActivePage('command');
                  handleSendMessage(prompt);
                }}
                onScanComplete={refreshHealth}
              />
            )}

            {activePage === 'system' && (
              <SystemMonitorPage
                telemetry={telemetry}
                history={telemetryHistory}
                onRefresh={refreshTelemetry}
              />
            )}

            {activePage === 'files' && (
              <FileExplorerPage
                onSendToJarvis={(prompt) => {
                  setActivePage('command');
                  handleSendMessage(prompt);
                }}
              />
            )}

            {activePage === 'dev' && <DevStudioPage />}

            {activePage === 'automation' && <AutomationLabPage />}

            {activePage === 'memory' && (
              <MemoryCentrePage
                sessions={sessions}
                activeSessionId={activeSessionId}
                onSelectSession={async (id) => {
                  await loadSession(id);
                  setActivePage('command');
                }}
                onDeleteSession={async (id) => {
                  await api.deleteSession(id);
                  const sessRes = await api.listSessions();
                  if (sessRes.ok) {
                    setSessions(sessRes.sessions || []);
                    if (id === activeSessionId && sessRes.sessions?.[0]) {
                      loadSession(sessRes.sessions[0].id);
                    }
                  }
                }}
              />
            )}

            {activePage === 'activity' && <ActivityLogPage />}

            {activePage === 'settings' && (
              <SettingsPage
                settings={settings}
                voice={voice}
                onSaveSettings={handleSaveSettings}
                onTestVoice={(sample) => voice.speak(sample)}
              />
            )}
          </div>
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={setActivePage}
        onSendDirective={(prompt) => {
          setActivePage('command');
          handleSendMessage(prompt);
        }}
        onBrowserSearch={handleQuickBrowserSearch}
      />
    </div>
  );
}
