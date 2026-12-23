import {
  Terminal,
  Activity,
  FolderOpen,
  Code2,
  Workflow,
  Brain,
  ScrollText,
  Settings,
} from 'lucide-react';

export const NAV_ITEMS = [
  { id: 'command', label: 'Command Centre', icon: Terminal },
  { id: 'system', label: 'System Monitor', icon: Activity },
  { id: 'files', label: 'File Explorer', icon: FolderOpen },
  { id: 'dev', label: 'Development Studio', icon: Code2 },
  { id: 'automation', label: 'Automation Lab', icon: Workflow },
  { id: 'memory', label: 'Memory Centre', icon: Brain },
  { id: 'activity', label: 'Activity Log', icon: ScrollText },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function Sidebar({ activePage, onSelect, health, pendingCount }) {
  return (
    <aside className="hidden lg:flex w-60 shrink-0 border-r border-black/10 bg-[#F7F7F7] flex-col justify-between min-h-0">
      <div className="p-4">
        <p className="px-3 pb-3 text-[11px] font-mono text-[#525252]">Workspace Modules</p>
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-black ${
                  active
                    ? 'bg-black text-white border border-black'
                    : 'text-[#525252] hover:text-black hover:bg-[#EFEFEF] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#525252]'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'command' && pendingCount > 0 && (
                  <span
                    className={`text-[11px] font-mono tabular-nums ${
                      active ? 'text-white' : 'text-black font-semibold'
                    }`}
                  >
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-black/10 space-y-2 text-xs text-[#525252]">
        <div className="flex items-center justify-between">
          <span>Network</span>
          <span className={health?.internetOnline ? 'text-black font-medium' : 'text-[#525252]'}>
            {health?.internetOnline ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>AI Brain</span>
          <span className={health?.aiReady ? 'text-black font-medium' : 'text-[#525252]'}>
            {health?.aiReady ? 'Ready' : health?.aiConfigured ? 'Standby' : 'Local Only'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Runtime</span>
          <span className="font-mono text-[11px] text-black">
            {health?.isWindows ? 'Windows' : health?.platform || 'Node'}
          </span>
        </div>
      </div>
    </aside>
  );
}
