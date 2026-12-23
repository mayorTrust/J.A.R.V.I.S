import { useEffect, useState } from 'react';
import {
  Folder,
  FileText,
  ArrowUp,
  Search,
  FolderPlus,
  FilePlus,
  Trash2,
  Save,
  Sparkles,
} from 'lucide-react';
import { api, formatBytes } from '../utils/api.js';

export function FileExplorerPage({ onSendToJarvis }) {
  const [currentPath, setCurrentPath] = useState('.');
  const [listing, setListing] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [selectedFile, setSelectedFile] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFileName, setNewFileName] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadDir = async (dir = '.') => {
    const res = await api.listFiles(dir);
    if (res.ok) {
      setListing(res);
      setCurrentPath(res.relativePath || '.');
      setSearchResults(null);
    } else {
      setStatusMsg(res.error);
    }
  };

  useEffect(() => {
    loadDir('.');
  }, []);

  const handleOpenItem = async (item) => {
    if (item.isDirectory) {
      await loadDir(item.path || item.relativePath);
    } else {
      const res = await api.readFile(item.path || item.relativePath);
      if (res.ok) {
        setSelectedFile(res.file);
        setEditContent(res.file.content);
        setIsEditing(false);
        setStatusMsg('');
      } else {
        setStatusMsg(res.error);
      }
    }
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    const res = await api.searchFiles(searchQuery.trim(), listing?.currentPath || currentPath);
    if (res.ok) setSearchResults(res.results);
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    const base = listing?.currentPath || currentPath;
    const target = base === '.' ? newFolderName.trim() : `${base}/${newFolderName.trim()}`;
    const res = await api.createFolder(target);
    if (res.ok) {
      setNewFolderName('');
      setStatusMsg(`Created folder ${res.relativePath}`);
      loadDir(listing?.currentPath || currentPath);
    } else {
      setStatusMsg(res.error);
    }
  };

  const handleCreateFile = async () => {
    if (!newFileName.trim()) return;
    const base = listing?.currentPath || currentPath;
    const target = base === '.' ? newFileName.trim() : `${base}/${newFileName.trim()}`;
    const res = await api.writeFile(target, '');
    if (res.ok) {
      setNewFileName('');
      setStatusMsg(`Created file ${res.relativePath}`);
      loadDir(listing?.currentPath || currentPath);
    } else {
      setStatusMsg(res.error);
    }
  };

  const handleSaveFile = async () => {
    if (!selectedFile) return;
    const res = await api.writeFile(selectedFile.path || selectedFile.relativePath, editContent);
    if (res.ok) {
      setIsEditing(false);
      setStatusMsg(`Saved ${selectedFile.relativePath}`);
      setSelectedFile({ ...selectedFile, content: editContent });
    } else {
      setStatusMsg(res.error);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const res = await api.deleteFile(deleteTarget.path || deleteTarget.relativePath, true);
    if (res.ok) {
      setStatusMsg(`Deleted ${deleteTarget.relativePath}`);
      if (selectedFile?.path === deleteTarget.path) {
        setSelectedFile(null);
      }
      loadDir(listing?.currentPath || currentPath);
    } else {
      setStatusMsg(res.error);
    }
    setDeleteTarget(null);
  };

  const itemsToRender = searchResults || listing?.items || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-hud text-lg font-bold tracking-[0.18em] text-black uppercase">
            File Explorer
          </h1>
          <p className="text-xs font-mono text-[#525252] mt-1">
            {listing?.currentPath || currentPath}
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search current tree..."
            className="hud-input rounded-lg px-3 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="hud-btn-primary px-3 py-1.5 text-xs font-mono rounded-lg flex items-center gap-1.5"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search</span>
          </button>
        </form>
      </div>

      {/* Authorized Quick Roots Switcher */}
      {listing?.allowedRoots?.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-mono uppercase text-[#737373]">Authorized Roots:</span>
          {listing.allowedRoots.map((root) => (
            <button
              key={root}
              type="button"
              onClick={() => loadDir(root)}
              className={`px-2.5 py-1 rounded text-[11px] font-mono border transition-colors ${
                listing.currentPath === root
                  ? 'border-black bg-black text-white'
                  : 'border-black/15 bg-white text-[#404040] hover:border-black hover:text-black'
              }`}
            >
              {root.split(/[\\/]/).filter(Boolean).pop() || root}
            </button>
          ))}
        </div>
      )}

      {statusMsg && (
        <div className="px-4 py-2 rounded-lg border border-black/25 bg-[#FAFAFA] text-xs font-mono text-[#0A0A0A]">
          ▸ {statusMsg}
        </div>
      )}

      {deleteTarget && (
        <div className="p-4 rounded-xl hud-panel hud-panel-amber flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-[#0A0A0A]">
            Confirm permanent deletion of <span className="font-mono font-bold text-black">{deleteTarget.name}</span>?
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="px-3.5 py-1.5 text-xs font-mono uppercase rounded-md bg-[#DC2626] border border-[#DC2626] text-white hover:bg-[#B91C1C]"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="hud-btn-ghost px-3.5 py-1.5 text-xs font-mono uppercase rounded-md"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Directory List */}
        <div className="lg:col-span-5 hud-panel rounded-xl overflow-hidden flex flex-col">
          <div className="p-3 border-b border-black/10 bg-[#FAFAFA] flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!listing?.parentPath}
              onClick={() => listing?.parentPath && loadDir(listing.parentPath)}
              className="hud-btn-ghost px-2.5 py-1.5 text-xs font-mono rounded-md disabled:opacity-30 flex items-center gap-1"
            >
              <ArrowUp className="w-3.5 h-3.5 text-black" />
              <span>Up</span>
            </button>
            {searchResults && (
              <button
                type="button"
                onClick={() => {
                  setSearchResults(null);
                  setSearchQuery('');
                }}
                className="px-2.5 py-1.5 text-xs font-mono rounded-md border border-black bg-black text-white"
              >
                Clear Search
              </button>
            )}
          </div>

          <div className="p-3 border-b border-black/10 space-y-2 bg-[#F5F5F5]">
            <div className="flex gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="New folder name..."
                className="flex-1 hud-input rounded-md px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={handleCreateFolder}
                className="hud-btn-ghost px-2.5 py-1 text-xs rounded-md flex items-center gap-1"
              >
                <FolderPlus className="w-3.5 h-3.5 text-black" />
                <span>Folder</span>
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="New file name (e.g. notes.md)..."
                className="flex-1 hud-input rounded-md px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={handleCreateFile}
                className="hud-btn-ghost px-2.5 py-1 text-xs rounded-md flex items-center gap-1"
              >
                <FilePlus className="w-3.5 h-3.5 text-black" />
                <span>File</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-black/10 max-h-[520px] overflow-y-auto">
            {itemsToRender.map((item) => (
              <div
                key={item.path}
                className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-black/5"
              >
                <button
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                >
                  {item.isDirectory ? (
                    <Folder className="w-4 h-4 text-black shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-[#525252] shrink-0" />
                  )}
                  <span className="text-xs text-[#0A0A0A] truncate">{item.name}</span>
                </button>
                <div className="flex items-center gap-3 shrink-0">
                  {!item.isDirectory && (
                    <span className="text-[11px] font-mono tabular-nums text-[#737373]">
                      {formatBytes(item.size)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="text-[#737373] hover:text-[#DC2626]"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {itemsToRender.length === 0 && (
              <p className="p-6 text-xs font-mono text-[#737373] text-center">No files found.</p>
            )}
          </div>
        </div>

        {/* File Preview & Editor */}
        <div className="lg:col-span-7 hud-panel rounded-xl overflow-hidden flex flex-col min-h-[420px]">
          {selectedFile ? (
            <>
              <div className="px-5 py-3.5 border-b border-black/10 bg-[#FAFAFA] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-mono font-semibold text-black truncate">{selectedFile.relativePath}</p>
                  <p className="text-[11px] font-mono text-[#737373]">
                    {formatBytes(selectedFile.size)} · Modified {new Date(selectedFile.modifiedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSendToJarvis(`Please summarize and inspect the file "${selectedFile.path || selectedFile.relativePath}".`)
                    }
                    className="hud-btn-ghost px-3 py-1.5 text-xs rounded-md flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-black" />
                    <span>Analyze</span>
                  </button>
                  {isEditing ? (
                    <button
                      type="button"
                      onClick={handleSaveFile}
                      className="hud-btn-primary px-3 py-1.5 text-xs font-mono uppercase rounded-md flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsEditing(true)}
                      className="hud-btn-ghost px-3 py-1.5 text-xs rounded-md"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>
              {isEditing ? (
                <textarea
                  value={editContent}
                  onChange={(e) => setEditContent(e.target.value)}
                  className="flex-1 w-full bg-[#FAFAFA] p-5 text-xs font-mono text-[#0A0A0A] focus:outline-none resize-none min-h-[420px]"
                />
              ) : (
                <pre className="flex-1 p-5 text-xs font-mono text-[#171717] bg-[#FAFAFA] overflow-auto max-h-[520px] whitespace-pre-wrap">
                  {selectedFile.content}
                </pre>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center">
              <p className="text-xs font-mono text-[#737373]">
                Select any text, source code, or config file to inspect, edit, or analyze with J.A.R.V.I.S.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
