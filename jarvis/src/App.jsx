import { useCallback, useEffect, useRef, useState } from 'react';
import { Sidebar, NAV_ITEMS } from './components/Sidebar.jsx';
import { TopBar } from './components/TopBar.jsx';
import { CommandCentrePage } from './pages/CommandCentrePage.jsx';
import { SystemMonitorPage } from './pages/SystemMonitorPage.jsx';
import { FileExplorerPage } from './pages/FileExplorerPage.jsx';
import { DevStudioPage } from './pages/DevStudioPage.jsx';
import { AutomationLabPage } from './pages/AutomationLabPage.jsx';
import { MemoryCentrePage } from './pages/MemoryCentrePage.jsx';
import { ActivityLogPage } from './pages/ActivityLogPage.jsx';
import { SettingsPage } from './pages/SettingsPage.jsx';
import { useJarvisVoice } from './voice/useJarvisVoice.js';
import { api } from './utils/api.js';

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
  const [isProcessing, setIsProcessing] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [bannerEvent, setBannerEvent] = useState(null);

  const greetingSpokenRef = useRef(false);
  const sendMessageRef = useRef(null);
  const requestSeqRef = useRef(0);

  const voice = useJarvisVoice({
    settings,
    onTranscriptReady: (spokenText) => {
      sendMessageRef.current?.(spokenText);
    },
  });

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
    const res = await api.getActivity({ limit: 20 });
    if (res.ok) setActivityLogs(res.logs || []);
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
      if (hRes.ok) setHealth(hRes);
      if (sRes.ok) setSettings(sRes.settings);
      if (sessRes.ok) setSessions(sessRes.sessions || []);

      await Promise.all([loadSession(''), refreshTelemetry(), refreshActivity()]);

      // Startup greeting (only after services actually initialized)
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
  }, [loadSession, refreshActivity, refreshTelemetry]);

  // Periodic telemetry polling
  useEffect(() => {
    const timer = setInterval(() => {
      refreshTelemetry();
    }, 5000);
    return () => clearInterval(timer);
  }, [refreshTelemetry]);

  // Server-Sent Events subscription for proactive alerts, reminders, and automations
  useEffect(() => {
    const source = new EventSource('/api/events');
    source.onmessage = (event) => {
      try {
        const parsed = JSON.parse(event.data);
        if (parsed.type === 'reminder-due') {
          const msg = `Reminder due, Sir: ${parsed.payload?.title}`;
          setBannerEvent(msg);
          window.jarvisDesktop?.notify?.('J.A.R.V.I.S. Reminder', msg);
          if (autoSpeak) voice.speak(msg);
          refreshActivity();
        } else if (parsed.type === 'proactive-alert') {
          const msg = parsed.payload?.message;
          setBannerEvent(msg);
          window.jarvisDesktop?.notify?.(parsed.payload?.title || 'J.A.R.V.I.S. Advisory', msg);
          refreshActivity();
        } else if (parsed.type === 'automation-ran' || parsed.type === 'memory-updated') {
          refreshActivity();
        } else if (parsed.type === 'core-interrupt') {
          // The user called Jarvis: fall silent immediately.
          voice.stopSpeaking();
        } else if (parsed.type === 'core-call' && parsed.payload?.source !== 'ui') {
          // Called from outside the UI (global hotkey, wake-word daemon): start listening.
          setActivePage('command');
          voice.startListening(false, { fromCore: true });
        }
      } catch {
        // ignore keepalive parse errors
      }
    };
    return () => source.close();
  }, [autoSpeak, refreshActivity, voice]);

  // Electron tray & global shortcut IPC bridges
  useEffect(() => {
    if (!window.jarvisDesktop) return undefined;
    const unsubVoice = window.jarvisDesktop.onToggleVoice(() => {
      setActivePage('command');
      if (voice.isListening) voice.stopListening();
      else voice.startListening(false);
    });
    const unsubNav = window.jarvisDesktop.onNavigate((page) => {
      if (page) setActivePage(page);
    });
    return () => {
      unsubVoice?.();
      unsubNav?.();
    };
  }, [voice]);

  const handleSendMessage = useCallback(
    async (text) => {
      if (!text.trim()) return;
      // Latest command wins: a newer request supersedes any one still in flight.
      const mySeq = ++requestSeqRef.current;
      const optimisticUser = {
        id: `temp-${Date.now()}`,
        role: 'user',
        content: text,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);
      setIsProcessing(true);

      const res = await api.sendMessage(activeSessionId, text);
      // A newer command took over; let it own the UI state.
      if (mySeq !== requestSeqRef.current) return;
      setIsProcessing(false);

      if (res.ok && res.interrupted) {
        // The user called Jarvis mid-task; the server already stopped the work.
        return;
      }

      if (res.ok) {
        setActiveSessionId(res.sessionId);
        setMessages((prev) => [
          ...prev.filter((m) => m.id !== optimisticUser.id),
          res.userMessage,
          res.assistantMessage,
        ]);
        if (res.pendingConfirmation) {
          setPendingConfirmations((prev) => [res.pendingConfirmation, ...prev]);
        }
        refreshActivity();
        refreshTelemetry();
        if (autoSpeak && res.assistantMessage?.content) {
          voice.speak(res.assistantMessage.content);
        }
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'assistant',
            content: res.error || 'Unable to process request.',
            created_at: new Date().toISOString(),
          },
        ]);
      }
    },
    [activeSessionId, autoSpeak, refreshActivity, refreshTelemetry, voice]
  );

  useEffect(() => {
    sendMessageRef.current = handleSendMessage;
  }, [handleSendMessage]);

  const handleResolveConfirmation = async (confirmationId, approved) => {
    setIsProcessing(true);
    const res = await api.confirmAction(confirmationId, approved);
    setIsProcessing(false);
    setPendingConfirmations((prev) => prev.filter((c) => c.id !== confirmationId));
    if (res.ok && res.assistantMessage) {
      setMessages((prev) => [...prev, res.assistantMessage]);
      refreshActivity();
      refreshTelemetry();
      if (autoSpeak) voice.speak(res.assistantMessage.content);
    }
  };

  const handleNewSession = async () => {
    const res = await api.createSession(`Session ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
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
      return res.settings;
    }
    return null;
  };

  return (
    <div className="min-h-screen bg-[#11100D] text-[#D6D6D6] flex flex-col">
      <TopBar activePage={activePage} onNavigate={setActivePage} onNewSession={handleNewSession} />

      {bannerEvent && (
        <div className="px-6 py-2 bg-[#1E1915] border-b border-[#9F654F]/40 flex items-center justify-between text-xs">
          <span>{bannerEvent}</span>
          <button
            type="button"
            onClick={() => setBannerEvent(null)}
            className="text-[#9F654F] hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="flex-1 flex flex-col lg:flex-row min-h-0">
        <nav className="lg:hidden flex items-center gap-1 overflow-x-auto px-4 py-2 border-b border-[#D6D6D6]/10 bg-[#14120F]">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              className={`px-3 py-1.5 text-xs rounded-md whitespace-nowrap shrink-0 ${
                activePage === item.id
                  ? 'bg-[#211D17] text-[#D6D6D6] border border-[#9F654F]/40'
                  : 'text-[#9B9A98]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <Sidebar
          activePage={activePage}
          onSelect={setActivePage}
          health={health}
          pendingCount={pendingConfirmations.length}
        />

        <main className="flex-1 min-w-0 p-6 lg:p-8 overflow-y-auto">
          <div className="max-w-7xl mx-auto">
            {activePage === 'command' && (
              <CommandCentrePage
                health={health}
                telemetry={telemetry}
                messages={messages}
                pendingConfirmations={pendingConfirmations}
                activityLogs={activityLogs}
                isProcessing={isProcessing}
                voice={voice}
                autoSpeak={autoSpeak}
                onToggleAutoSpeak={() => setAutoSpeak((prev) => !prev)}
                onSendMessage={handleSendMessage}
                onResolveConfirmation={handleResolveConfirmation}
                onQuickPrompt={(prompt) => handleSendMessage(prompt)}
                onNavigate={setActivePage}
                onOpenApp={(appName) => api.launchApp(appName)}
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
    </div>
  );
}
