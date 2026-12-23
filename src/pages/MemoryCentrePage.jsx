import { useEffect, useState } from 'react';
import { Pin, Plus, Trash2, MessageSquare } from 'lucide-react';
import { api } from '../utils/api.js';

export function MemoryCentrePage({ sessions, activeSessionId, onSelectSession, onDeleteSession }) {
  const [memories, setMemories] = useState([]);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [search, setSearch] = useState('');
  const [newCategory, setNewCategory] = useState('preference');
  const [newContent, setNewContent] = useState('');
  const [newImportance, setNewImportance] = useState(3);

  const loadMemories = async () => {
    const res = await api.listMemories(categoryFilter, search);
    if (res.ok) setMemories(res.memories || []);
  };

  useEffect(() => {
    loadMemories();
  }, [categoryFilter, search]);

  const handleAddMemory = async (e) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    const res = await api.addMemory({
      category: newCategory,
      content: newContent.trim(),
      importance: Number(newImportance),
    });
    if (res.ok) {
      setNewContent('');
      loadMemories();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-hud text-lg font-bold tracking-[0.18em] text-black uppercase">
          Neural Memory Vault
        </h1>
        <p className="text-xs text-[#525252] mt-1">
          Curate J.A.R.V.I.S.&apos;s persistent long-term knowledge, personal preferences, and archived command sessions.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-5">
          <form onSubmit={handleAddMemory} className="hud-panel rounded-xl p-5 space-y-3">
            <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
              Commit Long-Term Memory
            </h2>
            <div className="flex flex-wrap gap-3">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="hud-input rounded-lg px-3 py-2 text-xs"
              >
                <option value="preference">Preference</option>
                <option value="project">Project</option>
                <option value="workflow">Workflow</option>
                <option value="personal">Personal</option>
              </select>
              <select
                value={newImportance}
                onChange={(e) => setNewImportance(Number(e.target.value))}
                className="hud-input rounded-lg px-3 py-2 text-xs"
              >
                <option value={5}>Priority 5 (Critical)</option>
                <option value={4}>Priority 4 (High)</option>
                <option value={3}>Priority 3 (Standard)</option>
                <option value={2}>Priority 2 (Low)</option>
              </select>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Example: My primary browser is Chrome and my projects live in C:\Projects..."
                className="flex-1 hud-input rounded-lg px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="hud-btn-primary px-4 py-2 text-xs font-mono uppercase rounded-lg flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Store</span>
              </button>
            </div>
          </form>

          <div className="hud-panel rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-[#FAFAFA] border border-black/12 rounded-lg">
                {['', 'preference', 'project', 'workflow', 'personal'].map((cat) => (
                  <button
                    key={cat || 'all'}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1 text-xs font-mono rounded-md transition-colors ${
                      categoryFilter === cat
                        ? 'bg-black text-white border border-black'
                        : 'text-[#525252] hover:text-black'
                    }`}
                  >
                    {cat ? cat.charAt(0).toUpperCase() + cat.slice(1) : 'All'}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search memories..."
                className="hud-input rounded-lg px-3 py-1.5 text-xs"
              />
            </div>

            <div className="divide-y divide-black/10">
              {memories.map((mem) => (
                <div key={mem.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm text-[#0A0A0A]">{mem.content}</p>
                    <p className="text-[11px] font-mono text-[#737373] uppercase">
                      {mem.category} · P{mem.importance} · updated {new Date(mem.updated_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateMemory(mem.id, { pinned: !mem.pinned });
                        loadMemories();
                      }}
                      className={`p-1.5 rounded-md ${
                        mem.pinned
                          ? 'text-white bg-black border border-black'
                          : 'text-[#737373] hover:text-black'
                      }`}
                      title="Pin memory"
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteMemory(mem.id);
                        loadMemories();
                      }}
                      className="p-1.5 text-[#737373] hover:text-[#DC2626]"
                      title="Delete memory"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {memories.length === 0 && (
                <p className="py-8 text-xs font-mono text-[#737373] text-center">
                  No stored memories match this filter. Tell J.A.R.V.I.S. &ldquo;Remember that...&rdquo; or add one above.
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 hud-panel rounded-xl p-5 space-y-4">
          <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
            Command Sessions
          </h2>
          <div className="divide-y divide-black/10">
            {sessions.map((sess) => (
              <div key={sess.id} className="py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectSession(sess.id)}
                  className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                >
                  <MessageSquare
                    className={`w-4 h-4 shrink-0 ${
                      sess.id === activeSessionId ? 'text-black' : 'text-[#A3A3A3]'
                    }`}
                  />
                  <div className="min-w-0">
                    <p
                      className={`text-xs truncate ${
                        sess.id === activeSessionId
                          ? 'font-bold text-black'
                          : 'font-medium text-[#262626]'
                      }`}
                    >
                      {sess.title}
                    </p>
                    <p className="text-[11px] font-mono text-[#737373]">
                      {new Date(sess.updated_at).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                </button>
                {sessions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteSession(sess.id)}
                    className="p-1 text-[#737373] hover:text-[#DC2626]"
                    title="Delete session"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
