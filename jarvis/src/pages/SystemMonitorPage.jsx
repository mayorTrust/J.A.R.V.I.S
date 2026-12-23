import { useState } from 'react';
import { RefreshCw, Volume2, Play, Pause, SkipForward, Lock, RotateCcw, Power, XCircle } from 'lucide-react';
import { api, formatBytes, formatDuration } from '../utils/api.js';

function Sparkline({ data = [], color = '#9F654F' }) {
  const width = 280;
  const height = 56;
  if (!data.length) return <div className="h-14 flex items-center text-xs text-[#9B9A98]">Collecting telemetry...</div>;
  const points = data
    .map((val, idx) => {
      const x = data.length === 1 ? width : (idx / (data.length - 1)) * width;
      const y = height - (Math.min(100, Math.max(0, val)) / 100) * (height - 8) - 4;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-14 overflow-visible">
      <polyline fill="none" stroke={color} strokeWidth="1.75" points={points} />
    </svg>
  );
}

export function SystemMonitorPage({ telemetry, history = [], onRefresh }) {
  const [procSearch, setProcSearch] = useState('');
  const [volume, setVolume] = useState(50);
  const [statusMsg, setStatusMsg] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState(null);

  const filteredProcesses = (telemetry?.processes?.top || []).filter((p) =>
    p.name.toLowerCase().includes(procSearch.toLowerCase())
  );

  const handleVolumeChange = async () => {
    const res = await api.setVolume(volume);
    setStatusMsg(res.ok ? `System volume set to ~${volume}%` : res.error);
  };

  const handleMedia = async (action) => {
    const res = await api.controlMedia(action);
    setStatusMsg(res.ok ? `Media command "${action}" sent.` : res.error);
  };

  const executeConfirmedAction = async () => {
    if (!pendingConfirm) return;
    if (pendingConfirm.type === 'power') {
      const res = await api.powerAction(pendingConfirm.action, true);
      setStatusMsg(res.ok ? `Executed ${pendingConfirm.action}.` : res.error);
    } else if (pendingConfirm.type === 'process') {
      const res = await api.terminateProcess(pendingConfirm.pid, true);
      setStatusMsg(res.ok ? `Terminated PID ${pendingConfirm.pid}.` : res.error);
      onRefresh();
    }
    setPendingConfirm(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#D6D6D6]">System Monitor</h1>
          <p className="text-xs text-[#9B9A98] mt-1">
            {telemetry ? `${telemetry.hostname} · ${telemetry.os} · Uptime ${formatDuration(telemetry.uptimeSeconds)}` : 'Loading host telemetry...'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="px-4 py-2 text-xs font-medium rounded-lg border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center gap-2 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Telemetry</span>
        </button>
      </div>

      {statusMsg && (
        <div className="px-4 py-2.5 rounded-lg border border-[#9F654F]/40 bg-[#1E1915] text-xs text-[#D6D6D6]">
          {statusMsg}
        </div>
      )}

      {pendingConfirm && (
        <div className="p-4 rounded-xl border border-[#9F654F]/60 bg-[#1E1915] flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-[#D6D6D6]">{pendingConfirm.label}</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={executeConfirmedAction}
              className="px-4 py-1.5 text-xs font-medium rounded-md bg-[#9F654F] text-[#11100D] hover:bg-[#B2765F] whitespace-nowrap"
            >
              Confirm Action
            </button>
            <button
              type="button"
              onClick={() => setPendingConfirm(null)}
              className="px-4 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#26221C] whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Telemetry Sparklines */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <p className="text-xs text-[#9B9A98]">Processor Utilization</p>
              <p className="text-2xl font-mono tabular-nums text-[#D6D6D6] mt-1">
                {telemetry ? `${telemetry.cpu.loadPercent}%` : '—'}
              </p>
            </div>
            <span className="text-xs font-mono text-[#9B9A98]">
              {telemetry ? `${telemetry.cpu.cores} Cores` : ''}
            </span>
          </div>
          <Sparkline data={history.map((h) => h.cpu)} color="#9F654F" />
          <p className="text-xs text-[#9B9A98] truncate">{telemetry?.cpu?.model}</p>
        </div>

        <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <p className="text-xs text-[#9B9A98]">Memory Allocation</p>
              <p className="text-2xl font-mono tabular-nums text-[#D6D6D6] mt-1">
                {telemetry ? `${telemetry.memory.usedPercent}%` : '—'}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#9B9A98]">
              {telemetry ? `${formatBytes(telemetry.memory.usedBytes)} / ${formatBytes(telemetry.memory.totalBytes)}` : ''}
            </span>
          </div>
          <Sparkline data={history.map((h) => h.mem)} color="#D6D6D6" />
          <p className="text-xs text-[#9B9A98]">
            Available: {telemetry ? formatBytes(telemetry.memory.freeBytes) : '—'}
          </p>
        </div>
      </div>

      {/* Storage, Audio & Power Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#D6D6D6]">Storage Volumes</h2>
          <div className="space-y-3">
            {(telemetry?.storage?.volumes || []).map((vol, i) => (
              <div key={i} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-mono text-[#D6D6D6]">{vol.mount}</span>
                  <span className="font-mono tabular-nums text-[#9B9A98]">
                    {formatBytes(vol.used)} / {formatBytes(vol.size)} ({vol.use}%)
                  </span>
                </div>
                <div className="h-1.5 bg-[#11100D] rounded-full overflow-hidden">
                  <div className="h-full bg-[#9F654F]" style={{ width: `${Math.min(100, vol.use)}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#D6D6D6]">Audio & Media Control</h2>
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-[#9B9A98]">
              <span>Windows Master Volume</span>
              <span className="font-mono tabular-nums text-[#D6D6D6]">{volume}%</span>
            </div>
            <div className="flex items-center gap-3">
              <Volume2 className="w-4 h-4 text-[#9F654F]" />
              <input
                type="range"
                min="0"
                max="100"
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="flex-1 accent-[#9F654F]"
              />
              <button
                type="button"
                onClick={handleVolumeChange}
                className="px-3 py-1 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16]"
              >
                Apply
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-2">
            <button
              type="button"
              onClick={() => handleMedia('play_pause')}
              className="flex-1 py-2 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center justify-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              <Pause className="w-3.5 h-3.5" />
              <span>Play / Pause</span>
            </button>
            <button
              type="button"
              onClick={() => handleMedia('next')}
              className="px-3 py-2 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center gap-1.5"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Next</span>
            </button>
          </div>
        </div>

        <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#D6D6D6]">Power & Session Controls</h2>
          <p className="text-xs text-[#9B9A98]">High-impact Windows commands always require confirmation.</p>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setPendingConfirm({ type: 'power', action: 'lock', label: 'Confirm locking the Windows workstation?' })}
              className="py-2.5 px-2 text-xs rounded-lg border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex flex-col items-center gap-1.5"
            >
              <Lock className="w-4 h-4 text-[#9B9A98]" />
              <span>Lock</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingConfirm({ type: 'power', action: 'restart', label: 'Confirm restarting the Windows computer?' })}
              className="py-2.5 px-2 text-xs rounded-lg border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex flex-col items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4 text-[#9F654F]" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              onClick={() => setPendingConfirm({ type: 'power', action: 'shutdown', label: 'Confirm shutting down the Windows computer?' })}
              className="py-2.5 px-2 text-xs rounded-lg border border-[#9F654F]/40 text-[#D6D6D6] hover:bg-[#49382B] flex flex-col items-center gap-1.5"
            >
              <Power className="w-4 h-4 text-[#9F654F]" />
              <span>Shut Down</span>
            </button>
          </div>
        </div>
      </div>

      {/* Processes Table */}
      <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#D6D6D6]/10 flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-sm font-semibold text-[#D6D6D6]">Active Processes ({telemetry?.processes?.total || 0})</h2>
          <input
            type="text"
            value={procSearch}
            onChange={(e) => setProcSearch(e.target.value)}
            placeholder="Filter process name..."
            className="bg-[#11100D] border border-[#D6D6D6]/15 rounded-md px-3 py-1.5 text-xs text-[#D6D6D6] placeholder:text-[#9B9A98]/60"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#D6D6D6]/10 text-[#9B9A98]">
              <tr>
                <th className="py-2.5 px-5 font-medium">PID</th>
                <th className="py-2.5 px-5 font-medium">Process Name</th>
                <th className="py-2.5 px-5 font-medium text-right">CPU %</th>
                <th className="py-2.5 px-5 font-medium text-right">Mem %</th>
                <th className="py-2.5 px-5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D6D6D6]/10">
              {filteredProcesses.map((p) => (
                <tr key={p.pid} className="hover:bg-[#1E1B16]/70">
                  <td className="py-2.5 px-5 font-mono tabular-nums text-[#9B9A98]">{p.pid}</td>
                  <td className="py-2.5 px-5 text-[#D6D6D6]">{p.name}</td>
                  <td className="py-2.5 px-5 font-mono tabular-nums text-right text-[#D6D6D6]">{p.cpu}%</td>
                  <td className="py-2.5 px-5 font-mono tabular-nums text-right text-[#9B9A98]">{p.mem}%</td>
                  <td className="py-2.5 px-5 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          type: 'process',
                          pid: p.pid,
                          label: `Confirm terminating process "${p.name}" (PID ${p.pid})?`,
                        })
                      }
                      className="inline-flex items-center gap-1 text-[#9F654F] hover:underline"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Terminate</span>
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
