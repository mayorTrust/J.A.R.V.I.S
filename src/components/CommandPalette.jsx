import { useEffect, useState } from 'react';
import { Search, Globe, FileText, Radar, Sparkles, X, ArrowRight } from 'lucide-react';
import { api } from '../utils/api.js';
import { NAV_ITEMS } from './Sidebar.jsx';

export function CommandPalette({ open, onClose, onNavigate, onSendDirective, onBrowserSearch }) {
  const [query, setQuery] = useState('');
  const [fileMatches, setFileMatches] = useState([]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setFileMatches([]);
      return;
    }
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setFileMatches([]);
      return;
    }
    const timer = setTimeout(async () => {
      const res = await api.searchPcFiles(trimmed, '', 6);
      if (res.ok) setFileMatches(res.results || []);
    }, 180);
    return () => clearTimeout(timer);
  }, [open, query]);

  if (!open) return null;

  const q = query.trim();
  const filteredNav = q
    ? NAV_ITEMS.filter((item) => item.label.toLowerCase().includes(q.toLowerCase()))
    : NAV_ITEMS.slice(0, 6);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-start justify-center pt-20 px-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl hud-panel rounded-xl overflow-hidden shadow-[0_24px_60px_-16px_rgba(0,0,0,0.3)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-black/12 bg-[#FAFAFA]">
          <Search className="w-4 h-4 text-black" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose();
              if (e.key === 'Enter' && q) {
                onSendDirective(q);
                onClose();
              }
            }}
            placeholder="Command J.A.R.V.I.S., search indexed PC files, or search the web..."
            className="flex-1 bg-transparent text-sm text-[#0A0A0A] placeholder:text-[#737373] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-[#525252] hover:text-black"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[420px] overflow-y-auto p-3 space-y-4 bg-white">
          {q && (
            <div className="space-y-1.5">
              <p className="px-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[#737373]">
                Instant Actions
              </p>
              <button
                type="button"
                onClick={() => {
                  onSendDirective(q);
                  onClose();
                }}
                className="w-full flex items-center justify-between px-3 py-2.5 rounded-lg bg-black text-white text-left text-xs hover:bg-[#1F1F1F] transition-colors"
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Sparkles className="w-4 h-4 text-white shrink-0" />
                  <span className="truncate">Ask J.A.R.V.I.S.: &ldquo;{q}&rdquo;</span>
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-white shrink-0" />
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {['google', 'youtube', 'github'].map((engine) => (
                  <button
                    key={engine}
                    type="button"
                    onClick={() => {
                      onBrowserSearch(q, engine);
                      onClose();
                    }}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#FAFAFA] border border-black/15 text-xs text-[#171717] hover:border-black hover:bg-[#F5F5F5]"
                  >
                    <Globe className="w-3.5 h-3.5 text-black shrink-0" />
                    <span className="truncate capitalize">Search {engine}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {fileMatches.length > 0 && (
            <div className="space-y-1">
              <p className="px-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[#737373]">
                Indexed PC Files
              </p>
              {fileMatches.map((f) => (
                <button
                  key={f.path}
                  type="button"
                  onClick={() => {
                    onSendDirective(`Inspect and summarize the file at "${f.path}"`);
                    onClose();
                  }}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-lg hover:bg-black/5 text-left"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <FileText className="w-3.5 h-3.5 text-black shrink-0" />
                    <span className="text-xs text-[#0A0A0A] truncate">{f.name}</span>
                  </span>
                  <span className="text-[10px] font-mono text-[#737373] truncate max-w-[260px]">
                    {f.path}
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1">
            <p className="px-2 font-mono text-[10px] uppercase tracking-[0.2em] text-[#737373]">
              HUD Subsystems
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {filteredNav.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onNavigate(item.id);
                      onClose();
                    }}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#FAFAFA] border border-black/12 hover:border-black text-xs text-[#262626] hover:text-black transition-colors"
                  >
                    <Icon className="w-3.5 h-3.5 text-black" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="px-4 py-2 border-t border-black/10 bg-[#FAFAFA] flex items-center justify-between text-[10px] font-mono text-[#525252]">
          <span className="flex items-center gap-1.5">
            <Radar className="w-3 h-3 text-black" />
            STARK TACTICAL LAUNCHER
          </span>
          <span>ENTER = DIRECTIVE · ESC = CLOSE</span>
        </div>
      </div>
    </div>
  );
}
