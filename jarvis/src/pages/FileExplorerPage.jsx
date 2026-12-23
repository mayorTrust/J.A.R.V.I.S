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
      await loadDir(item.relativePath);
    } else {
      const res = await api.readFile(item.relativePath);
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
    const res = await api.searchFiles(searchQuery.trim(), currentPath);
    if (res.ok) setSearchResults(res.results);
  };

  const handleCreateFolder = async () => {
    if (!newFolderName.trim()) return;
    const target = currentPath === '.' ? newFolderName.trim() : `${currentPath}/${newFolderName.trim()}`;
    const res = await api.createFolder(target);
    if (res.ok) {
      setNewFolderName('');
      setStatusMsg(`Created folder ${res.relativePath}`);
      loadDir(currentPath);
    } else {
      setStatusMsg(res.error);
    }
  };

  const handleCreateFile = async () => {
    if (!newFileName.trim()) return;
    const target = currentPath === '.' ? newFileName.trim() : `${currentPath}/${newFileName.trim()}`;
    const res = await api.writeFile(target, '');
    if (res.ok) {
      setNewFileName('');
      setStatusMsg(`Created file ${res.relativePath}`);
      loadDir(currentPath);
    } else {
      setStatusMsg(res.error);
    }
  };

  const handleSaveFile = async () => {
    if (!selectedFile) return;
    const res = await api.writeFile(selectedFile.relativePath, editContent);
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
    const res = await api.deleteFile(deleteTarget.relativePath, true);
    if (res.ok) {
      setStatusMsg(`Deleted ${deleteTarget.relativePath}`);
      if (selectedFile?.relativePath === deleteTarget.relativePath) {
        setSelectedFile(null);
      }
      loadDir(currentPath);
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
          <h1 className="text-xl font-semibold text-[#D6D6D6]">File Explorer</h1>
          <p className="text-xs font-mono text-[#9B9A98] mt-1">
            Workspace Root · /{currentPath === '.' ? '' : currentPath}
          </p>
        </div>

        <form onSubmit={handleSearch} className="flex items-center gap-2">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search files..."
            className="bg-[#171512] border border-[#D6D6D6]/15 rounded-lg px-3 py-1.5 text-xs text-[#D6D6D6]"
          />
          <button
            type="submit"
            className="px-3 py-1.5 text-xs rounded-lg border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center gap-1.5"
          >
            <Search className="w-3.5 h-3.5" />
            <span>Search</span>
          </button>
        </form>
      </div>

      {statusMsg && (
        <div className="px-4 py-2 rounded-lg border border-[#D6D6D6]/15 bg-[#171512] text-xs text-[#D6D6D6]">
          {statusMsg}
        </div>
      )}

      {deleteTarget && (
        <div className="p-4 rounded-xl border border-[#9F654F]/60 bg-[#1E1915] flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs text-[#D6D6D6]">
            Confirm permanent deletion of <span className="font-mono">{deleteTarget.relativePath}</span>?
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleConfirmDelete}
              className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#9F654F] text-[#11100D]"
            >
              Delete
            </button>
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              className="px-3.5 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6]"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Directory List */}
        <div className="lg:col-span-5 border border-[#D6D6D6]/10 bg-[#171512] rounded-xl overflow-hidden flex flex-col">
          <div className="p-3 border-b border-[#D6D6D6]/10 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!listing?.parentPath}
              onClick={() => listing?.parentPath && loadDir(listing.parentPath)}
              className="px-2.5 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] disabled:opacity-35 flex items-center gap-1"
            >
              <ArrowUp className="w-3.5 h-3.5" />
              <span>Up</span>
            </button>
            {searchResults && (
              <button
                type="button"
                onClick={() => {
                  setSearchResults(null);
                  setSearchQuery('');
                }}
                className="px-2.5 py-1.5 text-xs rounded-md border border-[#9F654F]/40 text-[#9F654F]"
              >
                Clear Search
              </button>
            )}
          </div>

          {/* Create Folder / File Bar */}
          <div className="p-3 border-b border-[#D6D6D6]/10 space-y-2 bg-[#14120F]">
            <div className="flex gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="New folder name..."
                className="flex-1 bg-[#11100D] border border-[#D6D6D6]/15 rounded-md px-2.5 py-1 text-xs text-[#D6D6D6]"
              />
              <button
                type="button"
                onClick={handleCreateFolder}
                className="px-2.5 py-1 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center gap-1"
              >
                <FolderPlus className="w-3.5 h-3.5 text-[#9F654F]" />
                <span>Folder</span>
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="New file name (e.g. notes.md)..."
                className="flex-1 bg-[#11100D] border border-[#D6D6D6]/15 rounded-md px-2.5 py-1 text-xs text-[#D6D6D6]"
              />
              <button
                type="button"
                onClick={handleCreateFile}
                className="px-2.5 py-1 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center gap-1"
              >
                <FilePlus className="w-3.5 h-3.5 text-[#9F654F]" />
                <span>File</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#D6D6D6]/10 max-h-[520px] overflow-y-auto">
            {itemsToRender.map((item) => (
              <div
                key={item.path}
                className="px-4 py-2.5 flex items-center justify-between gap-2 hover:bg-[#1E1B16]/70"
              >
                <button
                  type="button"
                  onClick={() => handleOpenItem(item)}
                  className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                >
                  {item.isDirectory ? (
                    <Folder className="w-4 h-4 text-[#9F654F] shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-[#9B9A98] shrink-0" />
                  )}
                  <span className="text-xs text-[#D6D6D6] truncate">{item.name}</span>
                </button>
                <div className="flex items-center gap-3 shrink-0">
                  {!item.isDirectory && (
                    <span className="text-[11px] font-mono tabular-nums text-[#9B9A98]">
                      {formatBytes(item.size)}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item)}
                    className="text-[#9B9A98] hover:text-[#9F654F]"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
            {itemsToRender.length === 0 && (
              <p className="p-6 text-xs text-[#9B9A98] text-center">No files found in this directory.</p>
            )}
          </div>
        </div>

        {/* File Preview & Editor */}
        <div className="lg:col-span-7 border border-[#D6D6D6]/10 bg-[#171512] rounded-xl overflow-hidden flex flex-col min-h-[420px]">
          {selectedFile ? (
            <>
              <div className="px-5 py-3.5 border-b border-[#D6D6D6]/10 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-mono text-[#D6D6D6]">{selectedFile.relativePath}</p>
                  <p className="text-[11px] font-mono text-[#9B9A98]">
                    {formatBytes(selectedFile.size)} · Modified {new Date(selectedFile.modifiedAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSendToJarvis(`Please summarize and inspect the file "${selectedFile.relativePath}".`)
                    }
                    className="px-3 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#9F654F]" />
                    <span>Summarize</span>
                  </button>
                  {isEditing ? (
                    <button
                      type="button"
                      onClick={handleSaveFile}
                      className="px-3 py-1.5 text-xs font-medium rounded-md bg-[#9F654F] text-[#11100D] flex items-center gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsEditing(true)}
                      className="px-3 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16]"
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
                  className="flex-1 w-full bg-[#11100D] p-5 text-xs font-mono text-[#D6D6D6] focus:outline-none resize-none min-h-[420px]"
                />
              ) : (
                <pre className="flex-1 p-5 text-xs font-mono text-[#D6D6D6] overflow-auto max-h-[520px] whitespace-pre-wrap">
                  {selectedFile.content}
                </pre>
              )}
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center">
              <p className="text-xs text-[#9B9A98]">
                Select any text, code, or configuration file from the left panel to preview, edit, or summarize.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
