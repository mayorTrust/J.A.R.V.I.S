import { useEffect, useState } from 'react';
import {
  Search,
  Volume2,
  VolumeX,
  OctagonX,
  Plus,
  Command,
  Globe,
  Cpu,
} from 'lucide-react';

export function TopBar({
  activePage,
  onNavigate,
  onNewSession,
  telemetry,
  coreState = 'idle',
  onInterrupt,
  onQuickBrowserSearch,
  onOpenPalette,
  hudSound,
  onToggleHudSound,
}) {
  const [clock, setClock] = useState(() => new Date());
  const [webQuery, setWebQuery] = useState('');

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const quickLinks = [
    { id: 'command', label: 'HUD Bridge' },
    { id: 'cortex', label: 'PC Cortex' },
    { id: 'system', label: 'Telemetry' },
    { id: 'files', label: 'Files' },
    { id: 'dev', label: 'Dev Studio' },
  ];

  const isActive = coreState === 'thinking' || coreState === 'acting' || coreState === 'speaking';

  const handleWebSubmit = (e) => {
    e.preventDefault();
    const q = webQuery.trim();
    if (!q) return;
    setWebQuery('');
    onQuickBrowserSearch?.(q);
  };

  return (
    <header className="h-14 shrink-0 border-b border-black/12 bg-white/95 backdrop-blur-sm px-4 lg:px-6 flex items-center justify-between gap-4 relative z-20">
      {/* Zone 1: Emblem & Brand */}
      <div className="flex items-center gap-4 shrink-0">
        <button
          type="button"
          onClick={() => onNavigate('command')}
          className="flex items-center gap-2.5 group focus-visible:outline-none"
        >
          <span className="relative w-7 h-7 rounded-full border-2 border-black bg-white flex items-center justify-center group-hover:bg-black/5 transition-colors">
            <span className="w-2.5 h-2.5 rounded-full bg-black" />
          </span>
          <div className="text-left leading-none">
            <div className="font-hud text-sm font-bold tracking-[0.24em] text-black">
              J.A.R.V.I.S.
            </div>
            <div className="text-[9px] font-mono tracking-[0.2em] text-[#525252] mt-0.5">
              STARK NEURAL OS · MK-VII
            </div>
          </div>
        </button>

        {/* Core State Pill */}
        <div
          className={`hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-mono uppercase tracking-wider ${
            coreState === 'thinking' || coreState === 'acting' || coreState === 'listening'
              ? 'border-black bg-black text-white'
              : 'border-black/20 bg-[#FAFAFA] text-[#171717]'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full hud-pulse-dot ${
              coreState === 'thinking' || coreState === 'acting' || coreState === 'listening'
                ? 'bg-white'
                : 'bg-black'
            }`}
          />
          <span>CORE: {coreState}</span>
        </div>
      </div>

      {/* Zone 2: Quick Nav + Instant Browser Search */}
      <div className="hidden md:flex items-center gap-5 flex-1 justify-center max-w-2xl">
        <nav className="hidden lg:flex items-center gap-5 text-xs font-display font-semibold tracking-wider uppercase">
          {quickLinks.map((link) => (
            <button
              key={link.id}
              type="button"
              onClick={() => onNavigate(link.id)}
              className={`whitespace-nowrap pb-0.5 border-b-2 transition-colors ${
                activePage === link.id
                  ? 'text-black border-black'
                  : 'text-[#666666] border-transparent hover:text-black hover:border-black/30'
              }`}
            >
              {link.label}
            </button>
          ))}
        </nav>

        <form onSubmit={handleWebSubmit} className="relative flex-1 max-w-xs">
          <Globe className="w-3.5 h-3.5 text-black/60 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={webQuery}
            onChange={(e) => setWebQuery(e.target.value)}
            placeholder="Quick browser search..."
            className="w-full hud-input rounded-full pl-8 pr-8 py-1 text-xs"
          />
          <button
            type="submit"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-black/60 hover:text-black"
            title="Search in browser"
          >
            <Search className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>

      {/* Zone 3: Live Telemetry + Actions */}
      <div className="flex items-center gap-2 shrink-0">
        {telemetry && (
          <div className="hidden xl:flex items-center gap-2 px-2.5 py-1 rounded border border-black/12 bg-[#FAFAFA] text-[10px] font-mono tabular-nums text-[#404040]">
            <Cpu className="w-3 h-3 text-black" />
            <span>{telemetry.cpu.loadPercent}%</span>
            <span className="text-black/20">|</span>
            <span>RAM {telemetry.memory.usedPercent}%</span>
            <span className="text-black/20">|</span>
            <span className="text-black font-semibold">
              {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        )}

        {isActive && (
          <button
            type="button"
            onClick={onInterrupt}
            className="px-2.5 py-1.5 text-[11px] font-mono rounded border border-[#DC2626] bg-[#DC2626]/10 text-[#B91C1C] hover:bg-[#DC2626] hover:text-white flex items-center gap-1 whitespace-nowrap transition-colors"
            title="Interrupt active task & silence J.A.R.V.I.S."
          >
            <OctagonX className="w-3.5 h-3.5" />
            <span>ABORT</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenPalette}
          className="hud-btn-ghost px-2.5 py-1.5 text-[11px] font-mono rounded flex items-center gap-1.5"
          title="Command Palette (Ctrl+K)"
        >
          <Command className="w-3.5 h-3.5 text-black" />
          <span className="hidden sm:inline">Ctrl+K</span>
        </button>

        <button
          type="button"
          onClick={onToggleHudSound}
          className="hud-btn-ghost p-1.5 rounded"
          title={hudSound ? 'Mute HUD audio cues' : 'Enable HUD audio cues'}
        >
          {hudSound ? (
            <Volume2 className="w-3.5 h-3.5 text-black" />
          ) : (
            <VolumeX className="w-3.5 h-3.5 text-[#737373]" />
          )}
        </button>

        <button
          type="button"
          onClick={onNewSession}
          className="hud-btn-primary px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">New Session</span>
        </button>
      </div>
    </header>
  );
}
