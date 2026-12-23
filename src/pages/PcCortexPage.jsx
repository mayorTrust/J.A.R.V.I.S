import { useEffect, useState } from 'react';
import {
  Radar,
  Globe,
  Search,
  RefreshCw,
  HardDrive,
  Cpu,
  Monitor,
  Wifi,
  AppWindow,
  Clipboard,
  Camera,
  FileText,
  ExternalLink,
  Sparkles,
  Play,
  Terminal,
} from 'lucide-react';
import { api, formatBytes } from '../utils/api.js';

const ENGINES = [
  { id: 'google', label: 'Google' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'github', label: 'GitHub' },
  { id: 'wikipedia', label: 'Wikipedia' },
  { id: 'duckduckgo', label: 'DuckDuckGo' },
  { id: 'stackoverflow', label: 'Stack Overflow' },
  { id: 'maps', label: 'Maps' },
  { id: 'amazon', label: 'Amazon' },
  { id: 'reddit', label: 'Reddit' },
];

export function PcCortexPage({ onSendToJarvis, onScanComplete }) {
  const [profile, setProfile] = useState(null);
  const [scanning, setScanning] = useState(false);
  const [fileQuery, setFileQuery] = useState('');
  const [fileResults, setFileResults] = useState([]);
  const [appFilter, setAppFilter] = useState('');
  const [windowsList, setWindowsList] = useState([]);
  const [clipboardText, setClipboardText] = useState('');
  const [statusBanner, setStatusBanner] = useState('');

  // Browser Command Deck state
  const [webQuery, setWebQuery] = useState('');
  const [engine, setEngine] = useState('google');
  const [directUrl, setDirectUrl] = useState('');
  const [researchResults, setResearchResults] = useState(null);
  const [searchingWeb, setSearchingWeb] = useState(false);

  const loadCortex = async () => {
    const [pRes, wRes, fRes] = await Promise.all([
      api.getPcProfile(),
      api.listWindows(),
      api.searchPcFiles('', '', 25),
    ]);
    if (pRes.ok) setProfile(pRes.profile);
    if (wRes.ok) setWindowsList(wRes.windows || []);
    if (fRes.ok) setFileResults(fRes.results || []);
  };

  useEffect(() => {
    loadCortex();
  }, []);

  const handleFullScan = async () => {
    setScanning(true);
    setStatusBanner('Scanning hardware sensors, installed applications, and PC file directories...');
    const res = await api.scanPcKnowledge(true);
    setScanning(false);
    if (res.ok) {
      setProfile(res.profile);
      setStatusBanner(
        `PC Knowledge Matrix synchronized: ${res.profile.fileIndex.filesCount} files & ${res.profile.installedApps.length} apps mapped.`
      );
      const fRes = await api.searchPcFiles(fileQuery, '', 30);
      if (fRes.ok) setFileResults(fRes.results || []);
      onScanComplete?.();
    } else {
      setStatusBanner(res.error || 'PC scan encountered an error.');
    }
  };

  const handleFileSearch = async (e) => {
    e?.preventDefault();
    const res = await api.searchPcFiles(fileQuery, '', 40);
    if (res.ok) setFileResults(res.results || []);
  };

  const handleBrowserSearch = async (e) => {
    e.preventDefault();
    if (!webQuery.trim()) return;
    setSearchingWeb(true);
    const res = await api.browserSearch(webQuery.trim(), { engine, alsoResearch: true });
    setSearchingWeb(false);
    if (res.ok) {
      setResearchResults(res.research);
      if (!res.browserLaunch?.launched && (res.clientOpenUrl || res.url)) {
        window.open(res.clientOpenUrl || res.url, '_blank', 'noopener,noreferrer');
      }
      setStatusBanner(`Browser search dispatched on ${res.engine}: "${webQuery.trim()}"`);
    } else {
      setStatusBanner(res.error || 'Search failed.');
    }
  };

  const handleOpenDirectUrl = async (e) => {
    e.preventDefault();
    if (!directUrl.trim()) return;
    const res = await api.openUrl(directUrl.trim());
    if (res.ok) {
      if (!res.launched && (res.clientOpenUrl || res.url)) {
        window.open(res.clientOpenUrl || res.url, '_blank', 'noopener,noreferrer');
      }
      setStatusBanner(`Opened ${res.url}`);
      setDirectUrl('');
    } else {
      setStatusBanner(res.error || 'Could not open URL.');
    }
  };

  const handleReadClipboard = async () => {
    const res = await api.readClipboard();
    if (res.ok) {
      setClipboardText(res.text || '(Clipboard is empty)');
    } else {
      setClipboardText(res.error || 'Clipboard unavailable.');
    }
  };

  const handleScreenshot = async () => {
    const res = await api.captureScreenshot();
    setStatusBanner(res.ok ? `Screenshot captured: ${res.filename}` : res.error);
  };

  const hw = profile?.hardware;
  const filteredApps = (profile?.installedApps || []).filter((a) =>
    a.name.toLowerCase().includes(appFilter.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Radar className="w-5 h-5 text-black" />
            <h1 className="font-hud text-lg font-bold tracking-[0.18em] text-black uppercase">
              PC Cortex &amp; Web Command
            </h1>
          </div>
          <p className="text-xs text-[#525252] mt-1">
            Everything J.A.R.V.I.S. knows about your machine — hardware matrix, full PC file index, installed software, clipboard, and live browser intelligence.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleScreenshot}
            className="hud-btn-ghost px-3 py-2 text-xs font-mono rounded-lg flex items-center gap-1.5"
          >
            <Camera className="w-3.5 h-3.5 text-black" />
            <span>Capture Screen</span>
          </button>
          <button
            type="button"
            disabled={scanning}
            onClick={handleFullScan}
            className="hud-btn-primary px-4 py-2 text-xs font-mono uppercase tracking-wider rounded-lg flex items-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>{scanning ? 'Scanning PC...' : 'Deep Scan PC'}</span>
          </button>
        </div>
      </div>

      {statusBanner && (
        <div className="px-4 py-2.5 rounded-lg border border-black/25 bg-[#FAFAFA] text-xs font-mono text-[#0A0A0A]">
          ▸ {statusBanner}
        </div>
      )}

      {/* Browser & Live Web Command Deck */}
      <section className="hud-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-black" />
            <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
              Browser Control &amp; Live Web Intelligence
            </h2>
          </div>
          <span className="text-[10px] font-mono text-[#737373]">
            OPENS YOUR BROWSER + FEEDS LIVE RESULTS TO J.A.R.V.I.S.
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <form onSubmit={handleBrowserSearch} className="lg:col-span-8 flex flex-wrap sm:flex-nowrap gap-2">
            <select
              value={engine}
              onChange={(e) => setEngine(e.target.value)}
              className="hud-input rounded-lg px-3 py-2 text-xs font-mono"
            >
              {ENGINES.map((eng) => (
                <option key={eng.id} value={eng.id}>
                  {eng.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={webQuery}
              onChange={(e) => setWebQuery(e.target.value)}
              placeholder="Tell J.A.R.V.I.S. what to search on the browser..."
              className="flex-1 min-w-[200px] hud-input rounded-lg px-3.5 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={searchingWeb || !webQuery.trim()}
              className="hud-btn-primary px-4 py-2 text-xs font-mono uppercase rounded-lg flex items-center gap-1.5 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{searchingWeb ? 'Searching...' : 'Search'}</span>
            </button>
          </form>

          <form onSubmit={handleOpenDirectUrl} className="lg:col-span-4 flex gap-2">
            <input
              type="text"
              value={directUrl}
              onChange={(e) => setDirectUrl(e.target.value)}
              placeholder="Open URL (e.g. github.com)..."
              className="flex-1 hud-input rounded-lg px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="hud-btn-ghost px-3 py-2 text-xs font-mono uppercase rounded-lg flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5 text-black" />
              <span>Go</span>
            </button>
          </form>
        </div>

        {researchResults?.results?.length > 0 && (
          <div className="pt-2 border-t border-black/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono uppercase tracking-wider text-black font-semibold">
                Live Web Intelligence ({researchResults.results.length} hits)
              </span>
              <button
                type="button"
                onClick={() =>
                  onSendToJarvis(
                    `Analyze and synthesize what we just researched about "${researchResults.query}".`
                  )
                }
                className="text-[11px] font-mono text-black font-semibold hover:underline flex items-center gap-1"
              >
                <Sparkles className="w-3 h-3" />
                <span>Ask J.A.R.V.I.S. to Synthesize</span>
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {researchResults.results.map((r, i) => (
                <a
                  key={i}
                  href={r.url}
                  target="_blank"
                  rel="noreferrer"
                  className="p-3 rounded-lg bg-[#FAFAFA] border border-black/12 hover:border-black transition-colors block space-y-1"
                >
                  <p className="text-xs font-semibold text-black line-clamp-1">{r.title}</p>
                  {r.snippet && <p className="text-[11px] text-[#404040] line-clamp-2">{r.snippet}</p>}
                  <p className="text-[10px] font-mono text-[#737373] truncate">{r.url}</p>
                </a>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Hardware Dossier Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="hud-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-black text-xs font-mono font-semibold uppercase">
            <Cpu className="w-4 h-4" />
            <span>Processor &amp; OS</span>
          </div>
          <p className="text-sm font-semibold text-black">{hw?.hostname || 'Scanning...'}</p>
          <p className="text-xs text-[#404040]">{hw?.cpu?.brand || '—'}</p>
          <p className="text-[11px] font-mono text-[#737373]">
            {hw ? `${hw.cpu.cores} Threads · ${hw.os}` : 'Click Deep Scan PC'}
          </p>
        </div>

        <div className="hud-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-black text-xs font-mono font-semibold uppercase">
            <Monitor className="w-4 h-4" />
            <span>Graphics &amp; Memory</span>
          </div>
          <p className="text-sm font-semibold text-black">
            {hw ? `${Math.round((hw.memoryTotalBytes / 1024 ** 3) * 10) / 10} GB RAM` : '—'}
          </p>
          <p className="text-xs text-[#404040] truncate">
            {hw?.gpus?.[0]?.model || 'Standard Display Adapter'}
          </p>
          <p className="text-[11px] font-mono text-[#737373]">
            {hw?.displays?.length
              ? `${hw.displays.length} Display(s) · ${hw.displays[0].resolutionX || '?'}x${hw.displays[0].resolutionY || '?'}`
              : 'Display info nominal'}
          </p>
        </div>

        <div className="hud-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-black text-xs font-mono font-semibold uppercase">
            <HardDrive className="w-4 h-4" />
            <span>Indexed Knowledge</span>
          </div>
          <p className="text-sm font-semibold text-black tabular-nums">
            {profile?.fileIndex?.filesCount || 0} Files · {profile?.installedApps?.length || 0} Apps
          </p>
          <p className="text-xs text-[#404040] truncate">
            Roots: {(profile?.userFolders || []).length} directories mapped
          </p>
          <p className="text-[11px] font-mono text-[#737373]">
            {profile?.lastScannedAt
              ? `Synced ${new Date(profile.lastScannedAt).toLocaleTimeString()}`
              : 'Pending scan'}
          </p>
        </div>

        <div className="hud-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-black text-xs font-mono font-semibold uppercase">
            <Wifi className="w-4 h-4" />
            <span>Network &amp; Identity</span>
          </div>
          <p className="text-sm font-semibold text-black">User: {hw?.username || '—'}</p>
          <p className="text-xs font-mono text-[#404040] truncate">
            {hw?.network?.[0]?.ip4 ? `IP: ${hw.network[0].ip4}` : 'Local Interface Active'}
          </p>
          <p className="text-[11px] font-mono text-[#737373] truncate">
            {hw?.workspaceRoot || 'Workspace ready'}
          </p>
        </div>
      </div>

      {/* Main Split: Instant PC File Index Search + Installed Apps & Clipboard/Windows */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Instant PC File Index */}
        <section className="lg:col-span-7 hud-panel rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
              Instant PC File Index ({profile?.fileIndex?.filesCount || 0} files)
            </h2>
            <form onSubmit={handleFileSearch} className="flex gap-2">
              <input
                type="text"
                value={fileQuery}
                onChange={(e) => setFileQuery(e.target.value)}
                placeholder="Locate any indexed file..."
                className="hud-input rounded-lg px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="hud-btn-primary px-3 py-1.5 text-xs font-mono rounded-lg"
              >
                Find
              </button>
            </form>
          </div>

          <div className="divide-y divide-black/10 max-h-[380px] overflow-y-auto">
            {fileResults.map((f) => (
              <div
                key={f.path}
                className="py-2.5 flex items-center justify-between gap-3 hover:bg-black/5 px-2 rounded"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-3.5 h-3.5 text-black shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs text-[#0A0A0A] font-medium truncate">{f.name}</p>
                    <p className="text-[10px] font-mono text-[#737373] truncate">{f.path}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 shrink-0">
                  <span className="text-[10px] font-mono tabular-nums text-[#525252]">
                    {f.is_dir ? 'DIR' : formatBytes(f.size)}
                  </span>
                  {!f.is_dir && (
                    <button
                      type="button"
                      onClick={() => onSendToJarvis(`Read and explain the file "${f.path}"`)}
                      className="text-[10px] font-mono text-black font-semibold hover:underline"
                    >
                      Inspect
                    </button>
                  )}
                </div>
              </div>
            ))}
            {fileResults.length === 0 && (
              <p className="py-8 text-center text-xs font-mono text-[#737373]">
                No matching files in index. Click &ldquo;Deep Scan PC&rdquo; to index your directories.
              </p>
            )}
          </div>
        </section>

        {/* Right 5 Cols: Installed Apps + Clipboard & Active Windows */}
        <div className="lg:col-span-5 space-y-5">
          {/* Installed Apps */}
          <section className="hud-panel rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AppWindow className="w-4 h-4 text-black" />
                <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
                  Installed Software ({filteredApps.length})
                </h2>
              </div>
              <input
                type="text"
                value={appFilter}
                onChange={(e) => setAppFilter(e.target.value)}
                placeholder="Filter apps..."
                className="hud-input rounded px-2.5 py-1 text-[11px] w-36"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
              {filteredApps.slice(0, 40).map((app, i) => (
                <button
                  key={`${app.name}-${i}`}
                  type="button"
                  onClick={async () => {
                    const res = await api.launchApp(app.name);
                    setStatusBanner(res.ok ? `Launched ${app.name}` : res.error);
                  }}
                  className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-[#FAFAFA] border border-black/12 hover:border-black text-left transition-colors"
                  title={`Launch ${app.name}`}
                >
                  <span className="text-xs text-[#0A0A0A] truncate">{app.name}</span>
                  <Play className="w-3 h-3 text-black shrink-0" />
                </button>
              ))}
              {filteredApps.length === 0 && (
                <p className="col-span-2 text-xs font-mono text-[#737373] py-4 text-center">
                  No applications matched filter.
                </p>
              )}
            </div>
          </section>

          {/* Clipboard & Open Windows */}
          <section className="hud-panel rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clipboard className="w-4 h-4 text-black" />
                <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
                  Clipboard &amp; Windows
                </h2>
              </div>
              <button
                type="button"
                onClick={handleReadClipboard}
                className="hud-btn-ghost px-2.5 py-1 text-[10px] font-mono uppercase rounded"
              >
                Read Clipboard
              </button>
            </div>

            {clipboardText && (
              <div className="p-2.5 rounded-lg bg-[#FAFAFA] border border-black/18 text-xs font-mono text-[#0A0A0A] break-words max-h-24 overflow-y-auto">
                {clipboardText}
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <p className="text-[10px] font-mono uppercase text-[#737373]">
                Active Desktop Windows ({windowsList.length})
              </p>
              {windowsList.length > 0 ? (
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {windowsList.slice(0, 8).map((w, i) => (
                    <div
                      key={i}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#FAFAFA] border border-black/12 text-xs"
                    >
                      <span className="truncate text-[#0A0A0A]">{w.title || w.processName}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          const r = await api.windowAction(w.title || w.processName, 'focus');
                          setStatusBanner(r.ok ? `Focused ${w.title}` : r.error);
                        }}
                        className="text-[10px] font-mono text-black font-semibold hover:underline shrink-0"
                      >
                        Focus
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] font-mono text-[#737373]">
                  Active window enumeration populates automatically when running on Windows/X11 desktop.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() =>
                onSendToJarvis('Inspect my PC profile, open windows, and give me a tactical readiness report.')
              }
              className="w-full hud-btn-ghost py-2 text-xs font-mono uppercase rounded-lg flex items-center justify-center gap-2"
            >
              <Terminal className="w-3.5 h-3.5 text-black" />
              <span>Run Full Cortex Briefing in Bridge</span>
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
