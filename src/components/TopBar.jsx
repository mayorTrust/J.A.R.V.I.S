export function TopBar({ activePage, onNavigate, onNewSession }) {
  const quickLinks = [
    { id: 'command', label: 'Command' },
    { id: 'system', label: 'System' },
    { id: 'files', label: 'Files' },
    { id: 'dev', label: 'Dev Studio' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <header className="h-14 shrink-0 border-b border-black/10 bg-white px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Single-line brand wordmark */}
      <button
        type="button"
        onClick={() => onNavigate('command')}
        className="text-base font-semibold tracking-wider text-black whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-black"
      >
        J.A.R.V.I.S.
      </button>

      {/* Zone 2: Concise single-line navigation links */}
      <nav className="hidden md:flex items-center gap-6 text-sm text-[#525252]">
        {quickLinks.map((link) => (
          <button
            key={link.id}
            type="button"
            onClick={() => onNavigate(link.id)}
            className={`whitespace-nowrap shrink-0 transition-colors pb-0.5 border-b ${
              activePage === link.id
                ? 'text-black font-medium border-black'
                : 'border-transparent hover:text-black hover:border-black/30'
            }`}
          >
            {link.label}
          </button>
        ))}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onNewSession}
          className="px-4 py-1.5 text-xs font-medium rounded-md bg-black text-white hover:bg-neutral-800 transition-colors whitespace-nowrap shrink-0"
        >
          New Session
        </button>
      </div>
    </header>
  );
}
