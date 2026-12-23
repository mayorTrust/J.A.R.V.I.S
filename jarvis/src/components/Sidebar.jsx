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
    <aside className="hidden lg:flex w-60 shrink-0 border-r border-[#D6D6D6]/10 bg-[#14120F] flex-col justify-between min-h-0">
      <div className="p-4">
        <p className="px-3 pb-3 text-[11px] font-mono text-[#9B9A98]">Workspace Modules</p>
        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm rounded-lg transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#9F654F] ${
                  active
                    ? 'bg-[#211D17] text-[#D6D6D6] border border-[#9F654F]/40'
                    : 'text-[#9B9A98] hover:text-[#D6D6D6] hover:bg-[#1A1713] border border-transparent'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#9F654F]' : 'text-[#9B9A98]'}`} />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'command' && pendingCount > 0 && (
                  <span className="text-[11px] font-mono tabular-nums text-[#9F654F]">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-[#D6D6D6]/10 space-y-2 text-xs text-[#9B9A98]">
        <div className="flex items-center justify-between">
          <span>Network</span>
          <span className={health?.internetOnline ? 'text-[#D6D6D6]' : 'text-[#9F654F]'}>
            {health?.internetOnline ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>AI Brain</span>
          <span className={health?.aiReady ? 'text-[#D6D6D6]' : 'text-[#9B9A98]'}>
            {health?.aiReady ? 'Ready' : health?.aiConfigured ? 'Standby' : 'Local Only'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Runtime</span>
          <span className="font-mono text-[11px] text-[#D6D6D6]">
            {health?.isWindows ? 'Windows' : health?.platform || 'Node'}
          </span>
        </div>
      </div>
    </aside>
  );
}
