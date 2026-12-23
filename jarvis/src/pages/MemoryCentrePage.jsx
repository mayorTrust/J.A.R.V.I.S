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
        <h1 className="text-xl font-semibold text-[#D6D6D6]">Memory Centre</h1>
        <p className="text-xs text-[#9B9A98] mt-1">
          Inspect, curate, and remove long-term facts, preferences, and conversation sessions stored locally in SQLite.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Persistent Long-Term Memories */}
        <div className="lg:col-span-8 space-y-5">
          <form onSubmit={handleAddMemory} className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#D6D6D6]">Add Memory Record</h2>
            <div className="flex flex-wrap gap-3">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-3 py-2 text-xs text-[#D6D6D6]"
              >
                <option value="preference">Preference</option>
                <option value="project">Project</option>
                <option value="workflow">Workflow</option>
                <option value="personal">Personal</option>
              </select>
              <select
                value={newImportance}
                onChange={(e) => setNewImportance(Number(e.target.value))}
                className="bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-3 py-2 text-xs text-[#D6D6D6]"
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
                placeholder="Example: My primary workspace project is TIVORA in C:\Projects\TIVORA..."
                className="flex-1 bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-3 py-2 text-xs text-[#D6D6D6]"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-[#9F654F] text-[#11100D] flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Save Memory</span>
              </button>
            </div>
          </form>

          <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 p-1 bg-[#11100D] rounded-lg">
                {['', 'preference', 'project', 'workflow', 'personal'].map((cat) => (
                  <button
                    key={cat || 'all'}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`px-3 py-1 text-xs rounded-md transition-colors ${
                      categoryFilter === cat
                        ? 'bg-[#211D17] text-[#D6D6D6]'
                        : 'text-[#9B9A98] hover:text-[#D6D6D6]'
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
                className="bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg px-3 py-1.5 text-xs text-[#D6D6D6]"
              />
            </div>

            <div className="divide-y divide-[#D6D6D6]/10">
              {memories.map((mem) => (
                <div key={mem.id} className="py-3.5 flex items-start justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-sm text-[#D6D6D6]">{mem.content}</p>
                    <p className="text-[11px] font-mono text-[#9B9A98]">
                      {mem.category} · priority {mem.importance} · updated {new Date(mem.updated_at).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        await api.updateMemory(mem.id, { pinned: !mem.pinned });
                        loadMemories();
                      }}
                      className={`p-1.5 rounded-md ${mem.pinned ? 'text-[#9F654F]' : 'text-[#9B9A98] hover:text-[#D6D6D6]'}`}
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
                      className="p-1.5 text-[#9B9A98] hover:text-[#9F654F]"
                      title="Delete memory"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {memories.length === 0 && (
                <p className="py-8 text-xs text-[#9B9A98] text-center">
                  No stored memories match this filter. Ask J.A.R.V.I.S. to remember preferences or add one above.
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Conversation Sessions */}
        <div className="lg:col-span-4 border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#D6D6D6]">Conversation Sessions</h2>
          <div className="divide-y divide-[#D6D6D6]/10">
            {sessions.map((sess) => (
              <div key={sess.id} className="py-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectSession(sess.id)}
                  className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                >
                  <MessageSquare
                    className={`w-4 h-4 shrink-0 ${
                      sess.id === activeSessionId ? 'text-[#9F654F]' : 'text-[#9B9A98]'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#D6D6D6] truncate">{sess.title}</p>
                    <p className="text-[11px] font-mono text-[#9B9A98]">
                      {new Date(sess.updated_at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </button>
                {sessions.length > 1 && (
                  <button
                    type="button"
                    onClick={() => onDeleteSession(sess.id)}
                    className="p-1 text-[#9B9A98] hover:text-[#9F654F]"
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
