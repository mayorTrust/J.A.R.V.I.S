import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../utils/api.js';

export function ActivityLogPage() {
  const [logs, setLogs] = useState([]);
  const [tierFilter, setTierFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');

  const loadLogs = async () => {
    const res = await api.getActivity({ limit: 150, tier: tierFilter, category: categoryFilter, search });
    if (res.ok) setLogs(res.logs || []);
  };

  useEffect(() => {
    loadLogs();
  }, [tierFilter, categoryFilter, search]);

  const tierStyle = (tier) => {
    if (tier === 'destructive') return 'text-[#DC2626] font-semibold';
    if (tier === 'sensitive') return 'text-black font-semibold';
    if (tier === 'reversible') return 'text-[#262626]';
    return 'text-[#737373]';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-hud text-lg font-bold tracking-[0.18em] text-black uppercase">
            Audit Ledger
          </h1>
          <p className="text-xs text-[#525252] mt-1">
            Immutable tactical ledger of every PC control action, browser query, autonomous thought, and security decision.
          </p>
        </div>
        <button
          type="button"
          onClick={loadLogs}
          className="hud-btn-primary px-4 py-2 text-xs font-mono uppercase rounded-lg flex items-center gap-2"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <select
          value={tierFilter}
          onChange={(e) => setTierFilter(e.target.value)}
          className="hud-input rounded-lg px-3 py-1.5 text-xs"
        >
          <option value="">All Security Tiers</option>
          <option value="read_only">Read-Only</option>
          <option value="reversible">Reversible</option>
          <option value="sensitive">Sensitive</option>
          <option value="destructive">Destructive</option>
        </select>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="hud-input rounded-lg px-3 py-1.5 text-xs"
        >
          <option value="">All Categories</option>
          <option value="system">System</option>
          <option value="browser">Browser &amp; Web</option>
          <option value="mind">Autonomous Mind</option>
          <option value="files">Files</option>
          <option value="developer">Developer</option>
          <option value="security">Security</option>
          <option value="automation">Automation</option>
          <option value="memory">Memory</option>
          <option value="productivity">Productivity</option>
        </select>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter actions or targets..."
          className="flex-1 min-w-[200px] hud-input rounded-lg px-3 py-1.5 text-xs"
        />
      </div>

      <div className="hud-panel rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-black/10 bg-[#FAFAFA] text-[#525252] font-mono uppercase text-[10px]">
              <tr>
                <th className="py-3 px-4 font-medium">Timestamp</th>
                <th className="py-3 px-4 font-medium">Category</th>
                <th className="py-3 px-4 font-medium">Action</th>
                <th className="py-3 px-4 font-medium">Tier</th>
                <th className="py-3 px-4 font-medium">Target</th>
                <th className="py-3 px-4 font-medium text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-black/5">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-[#737373] whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#404040] uppercase text-[11px]">{log.category}</td>
                  <td className="py-2.5 px-4 text-[#0A0A0A]">
                    <div>{log.action}</div>
                    {log.details && (
                      <div className="text-[11px] font-mono text-[#737373] mt-0.5 truncate max-w-md">
                        {log.details}
                      </div>
                    )}
                  </td>
                  <td className={`py-2.5 px-4 font-mono whitespace-nowrap uppercase text-[11px] ${tierStyle(log.tier)}`}>
                    {log.tier}
                  </td>
                  <td className="py-2.5 px-4 font-mono text-[#525252] truncate max-w-[180px]">
                    {log.target || '—'}
                  </td>
                  <td
                    className={`py-2.5 px-4 font-mono text-right whitespace-nowrap uppercase text-[11px] ${
                      log.status === 'error' || log.status === 'denied'
                        ? 'text-[#DC2626] font-semibold'
                        : log.status === 'pending_confirmation'
                          ? 'text-[#525252] font-semibold'
                          : 'text-black font-semibold'
                    }`}
                  >
                    {log.status}
                  </td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center font-mono text-[#737373]">
                    No audit entries match the current filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
