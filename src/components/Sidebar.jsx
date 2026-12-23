import {
  Terminal,
  Radar,
  Activity,
  FolderOpen,
  Code2,
  Workflow,
  Brain,
  ScrollText,
  Settings,
} from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'command', label: 'Command Bridge', code: '01', icon: Terminal },
  { id: 'cortex', label: 'PC Cortex & Web', code: '02', icon: Radar },
  { id: 'system', label: 'System Telemetry', code: '03', icon: Activity },
  { id: 'files', label: 'File Explorer', code: '04', icon: FolderOpen },
  { id: 'dev', label: 'Dev Studio', code: '05', icon: Code2 },
  { id: 'automation', label: 'Automation Lab', code: '06', icon: Workflow },
  { id: 'memory', label: 'Neural Memory', code: '07', icon: Brain },
  { id: 'activity', label: 'Audit Ledger', code: '08', icon: ScrollText },
  { id: 'settings', label: 'Core Config', code: '09', icon: Settings },
];

export function Sidebar({ activePage, onSelect, health, pendingCount, thoughtsCount = 0 }) {
  return (
    <aside className="hidden lg:flex w-64 shrink-0 border-r border-black/10 bg-white flex-col justify-between min-h-0">
      <div className="p-4">
        <div className="flex items-center justify-between px-3 pb-3">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#737373]">
            HUD Subsystems
          </p>
          <span className="font-mono text-[10px] text-black/60">9 MOD</span>
        </div>

        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg transition-all whitespace-nowrap focus-visible:outline-none ${
                  active
                    ? 'bg-black text-white border border-black shadow-[0_6px_16px_-8px_rgba(0,0,0,0.45)]'
                    : 'text-[#404040] hover:text-black hover:bg-black/5 border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-white' : 'text-[#525252]'
                    }`}
                  />
                  <span className="truncate font-medium">{item.label}</span>
                </span>
                <span className="flex items-center gap-1.5 shrink-0">
                  {item.id === 'command' && pendingCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-bold tabular-nums ${
                        active
                          ? 'bg-white text-black border-white'
                          : 'bg-black text-white border-black'
                      }`}
                    >
                      {pendingCount}
                    </span>
                  )}
                  {item.id === 'cortex' && health?.pcIndexedFiles > 0 && (
                    <span
                      className={`text-[10px] font-mono tabular-nums ${
                        active ? 'text-white/80' : 'text-[#525252]'
                      }`}
                    >
                      {health.pcIndexedFiles}
                    </span>
                  )}
                  {item.id !== 'command' && !(item.id === 'cortex' && health?.pcIndexedFiles > 0) && (
                    <span
                      className={`text-[10px] font-mono ${
                        active ? 'text-white/60' : 'text-[#A3A3A3]'
                      }`}
                    >
                      {item.code}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Diagnostics Footer */}
      <div className="p-4 border-t border-black/10 bg-[#FAFAFA] space-y-2.5 text-xs">
        <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#737373]">
          Neural Telemetry
        </p>
        <div className="flex items-center justify-between">
          <span className="text-[#525252]">Uplink</span>
          <span className="font-mono text-[11px] flex items-center gap-1.5 text-black font-medium">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                health?.internetOnline ? 'bg-black' : 'bg-[#A3A3A3]'
              }`}
            />
            {health?.internetOnline ? 'ONLINE' : 'OFFLINE'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#525252]">Cognitive Engine</span>
          <span className="font-mono text-[11px] text-black font-medium truncate max-w-[125px]">
            {health?.aiReady ? health.provider?.toUpperCase() || 'NEURAL' : 'LOCAL CORTEX'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#525252]">PC Knowledge</span>
          <span className="font-mono text-[11px] text-[#0A0A0A] tabular-nums">
            {health?.pcIndexedFiles || 0} files · {health?.pcInstalledApps || 0} apps
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#525252]">Mind Thoughts</span>
          <span className="font-mono text-[11px] text-black font-medium tabular-nums">
            {thoughtsCount} active
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-[#525252]">Host OS</span>
          <span className="font-mono text-[11px] text-[#262626] uppercase">
            {health?.isWindows ? 'WINDOWS PC' : health?.platform || 'NODE'}
          </span>
        </div>
      </div>
    </aside>
  );
}
