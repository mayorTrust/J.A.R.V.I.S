import { useState } from 'react';
import { RefreshCw, Volume2, Play, Pause, SkipForward, Lock, RotateCcw, Power, XCircle, Sun } from 'lucide-react';
import { api, formatBytes, formatDuration } from '../utils/api.js';

function Sparkline({ data = [], color = '#000000', id = 'spark' }) {
  const width = 280;
  const height = 60;
  if (!data.length) {
    return <div className="h-14 flex items-center text-xs font-mono text-[#737373]">CALIBRATING TELEMETRY...</div>;
  }
  const points = data
    .map((val, idx) => {
      const x = data.length === 1 ? width : (idx / (data.length - 1)) * width;
      const y = height - (Math.min(100, Math.max(0, val)) / 100) * (height - 10) - 5;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const areaPoints = `0,${height} ${points} ${width},${height}`;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-14 overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.18" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <polygon fill={`url(#${id})`} points={areaPoints} />
      <polyline fill="none" stroke={color} strokeWidth="2" points={points} />
    </svg>
  );
}

export function SystemMonitorPage({ telemetry, history = [], onRefresh }) {
  const [procSearch, setProcSearch] = useState('');
  const [volume, setVolume] = useState(50);
  const [brightness, setBrightness] = useState(75);
  const [statusMsg, setStatusMsg] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState(null);

  const filteredProcesses = (telemetry?.processes?.top || []).filter((p) =>
    p.name.toLowerCase().includes(procSearch.toLowerCase())
  );

  const handleVolumeChange = async () => {
    const res = await api.setVolume(volume);
    setStatusMsg(res.ok ? `System volume calibrated to ~${volume}%` : res.error);
  };

  const handleBrightnessChange = async () => {
    const res = await api.setBrightness(brightness);
    setStatusMsg(res.ok ? `Display luminance set to ${brightness}%` : res.error);
  };

  const handleMedia = async (action) => {
    const res = await api.controlMedia(action);
    setStatusMsg(res.ok ? `Media command "${action}" dispatched.` : res.error);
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
          <h1 className="font-hud text-lg font-bold tracking-[0.18em] text-black uppercase">
            System Telemetry
          </h1>
          <p className="text-xs font-mono text-[#525252] mt-1">
            {telemetry
              ? `${telemetry.hostname} // ${telemetry.os} // UPTIME ${formatDuration(telemetry.uptimeSeconds)}`
              : 'Loading host telemetry...'}
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="hud-btn-primary px-4 py-2 text-xs font-mono uppercase rounded-lg flex items-center gap-2 whitespace-nowrap"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Sensors</span>
        </button>
      </div>

      {statusMsg && (
        <div className="px-4 py-2.5 rounded-lg border border-black/25 bg-[#FAFAFA] text-xs font-mono text-[#0A0A0A]">
          ▸ {statusMsg}
        </div>
      )}

      {pendingConfirm && (
        <div className="p-4 rounded-xl hud-panel hud-panel-amber flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-[#0A0A0A] font-medium">{pendingConfirm.label}</div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={executeConfirmedAction}
              className="hud-btn-primary px-4 py-1.5 text-xs font-mono uppercase rounded-md"
            >
              Confirm
            </button>
            <button
              type="button"
              onClick={() => setPendingConfirm(null)}
              className="hud-btn-ghost px-4 py-1.5 text-xs font-mono uppercase rounded-md"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Telemetry Sparklines */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="hud-panel rounded-xl p-5 space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#737373]">Processor Load</p>
              <p className="text-3xl font-mono font-semibold tabular-nums text-black mt-1">
                {telemetry ? `${telemetry.cpu.loadPercent}%` : '—'}
              </p>
            </div>
            <span className="text-xs font-mono text-[#525252]">
              {telemetry ? `${telemetry.cpu.cores} THREADS` : ''}
            </span>
          </div>
          <Sparkline data={history.map((h) => h.cpu)} color="#000000" id="cpuGrad" />
          <p className="text-xs text-[#525252] truncate">{telemetry?.cpu?.model}</p>
        </div>

        <div className="hud-panel rounded-xl p-5 space-y-3">
          <div className="flex items-baseline justify-between">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#737373]">Memory Allocation</p>
              <p className="text-3xl font-mono font-semibold tabular-nums text-black mt-1">
                {telemetry ? `${telemetry.memory.usedPercent}%` : '—'}
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#525252]">
              {telemetry ? `${formatBytes(telemetry.memory.usedBytes)} / ${formatBytes(telemetry.memory.totalBytes)}` : ''}
            </span>
          </div>
          <Sparkline data={history.map((h) => h.mem)} color="#404040" id="memGrad" />
          <p className="text-xs text-[#525252]">
            Available: {telemetry ? formatBytes(telemetry.memory.freeBytes) : '—'}
          </p>
        </div>
      </div>

      {/* Storage, Audio/Display & Power Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="hud-panel rounded-xl p-5 space-y-3">
          <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
            Storage Volumes
          </h2>
          <div className="space-y-3">
            {(telemetry?.storage?.volumes || []).map((vol, i) => (
              <div key={i} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-mono font-semibold text-black">{vol.mount}</span>
                  <span className="font-mono tabular-nums text-[#525252]">
                    {formatBytes(vol.used)} / {formatBytes(vol.size)} ({vol.use}%)
                  </span>
                </div>
                <div className="h-1.5 bg-black/10 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      vol.use > 88 ? 'bg-[#DC2626]' : 'bg-black'
                    }`}
                    style={{ width: `${Math.min(100, vol.use)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="hud-panel rounded-xl p-5 space-y-4">
          <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
            Audio, Display &amp; Media
          </h2>
          <div className="space-y-2">
            <div className="flex justify-between text-xs text-[#525252]">
              <span>Master Volume</span>
              <span className="font-mono tabular-nums text-black font-semibold">{volume}%</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Volume2 className="w-4 h-4 text-black" />
              <input
                type="range"
                min="0"
                max="100"
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                className="flex-1 accent-black"
              />
              <button
                type="button"
                onClick={handleVolumeChange}
                className="hud-btn-ghost px-2.5 py-1 text-[11px] font-mono rounded"
              >
                Set
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-xs text-[#525252]">
              <span>Screen Brightness</span>
              <span className="font-mono tabular-nums text-black font-semibold">{brightness}%</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Sun className="w-4 h-4 text-black" />
              <input
                type="range"
                min="5"
                max="100"
                value={brightness}
                onChange={(e) => setBrightness(Number(e.target.value))}
                className="flex-1 accent-black"
              />
              <button
                type="button"
                onClick={handleBrightnessChange}
                className="hud-btn-ghost px-2.5 py-1 text-[11px] font-mono rounded"
              >
                Set
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleMedia('play_pause')}
              className="flex-1 hud-btn-ghost py-2 text-xs rounded-md flex items-center justify-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5 text-black" />
              <Pause className="w-3.5 h-3.5 text-black" />
              <span>Play / Pause</span>
            </button>
            <button
              type="button"
              onClick={() => handleMedia('next')}
              className="hud-btn-ghost px-3 py-2 text-xs rounded-md flex items-center gap-1.5"
            >
              <SkipForward className="w-3.5 h-3.5 text-black" />
              <span>Next</span>
            </button>
          </div>
        </div>

        <div className="hud-panel rounded-xl p-5 space-y-3">
          <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
            Power Matrix
          </h2>
          <p className="text-xs text-[#525252]">
            High-impact Windows power directives always require explicit authorization.
          </p>
          <div className="grid grid-cols-3 gap-2 pt-2">
            <button
              type="button"
              onClick={() =>
                setPendingConfirm({ type: 'power', action: 'lock', label: 'Confirm locking this workstation?' })
              }
              className="hud-btn-ghost py-3 px-2 text-xs rounded-lg flex flex-col items-center gap-1.5"
            >
              <Lock className="w-4 h-4 text-black" />
              <span>Lock</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setPendingConfirm({ type: 'power', action: 'restart', label: 'Confirm restarting this PC?' })
              }
              className="hud-btn-ghost py-3 px-2 text-xs rounded-lg flex flex-col items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4 text-black" />
              <span>Restart</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setPendingConfirm({ type: 'power', action: 'shutdown', label: 'Confirm shutting down this PC?' })
              }
              className="py-3 px-2 text-xs font-medium rounded-lg border border-[#DC2626] bg-[#DC2626]/5 text-[#B91C1C] hover:bg-[#DC2626] hover:text-white flex flex-col items-center gap-1.5 transition-colors"
            >
              <Power className="w-4 h-4" />
              <span>Shut Down</span>
            </button>
          </div>
        </div>
      </div>

      {/* Processes Table */}
      <div className="hud-panel rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-black/10 bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-4">
          <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
            Active Processes ({telemetry?.processes?.total || 0})
          </h2>
          <input
            type="text"
            value={procSearch}
            onChange={(e) => setProcSearch(e.target.value)}
            placeholder="Filter process name..."
            className="hud-input rounded-md px-3 py-1.5 text-xs"
          />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-black/10 text-[#525252] bg-[#F5F5F5] font-mono uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-5 font-medium">PID</th>
                <th className="py-2.5 px-5 font-medium">Process Name</th>
                <th className="py-2.5 px-5 font-medium text-right">CPU %</th>
                <th className="py-2.5 px-5 font-medium text-right">Mem %</th>
                <th className="py-2.5 px-5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10">
              {filteredProcesses.map((p) => (
                <tr key={p.pid} className="hover:bg-black/5">
                  <td className="py-2.5 px-5 font-mono tabular-nums text-[#737373]">{p.pid}</td>
                  <td className="py-2.5 px-5 text-[#0A0A0A] font-medium">{p.name}</td>
                  <td className="py-2.5 px-5 font-mono tabular-nums text-right text-black font-semibold">{p.cpu}%</td>
                  <td className="py-2.5 px-5 font-mono tabular-nums text-right text-[#404040]">{p.mem}%</td>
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
                      className="inline-flex items-center gap-1 text-[#DC2626] hover:underline font-mono text-[11px]"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Kill</span>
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
