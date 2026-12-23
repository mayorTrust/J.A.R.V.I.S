import { useEffect, useState } from 'react';
import { Play, GitBranch, Terminal, Sparkles, ExternalLink } from 'lucide-react';
import { api } from '../utils/api.js';

export function DevStudioPage() {
  const [projects, setProjects] = useState([]);
  const [activeProject, setActiveProject] = useState(null);
  const [terminalOutput, setTerminalOutput] = useState('Ready for authorized developer commands.');
  const [runningCmd, setRunningCmd] = useState(false);
  const [pendingCmd, setPendingCmd] = useState(null);
  const [errorInput, setErrorInput] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [diagnosing, setDiagnosing] = useState(false);

  useEffect(() => {
    api.listProjects().then((res) => {
      if (res.ok && res.projects?.length) {
        setProjects(res.projects);
        setActiveProject(res.projects[0]);
      }
    });
  }, []);

  const runCommand = async (binary, args, confirmed = false) => {
    setRunningCmd(true);
    const cwd = activeProject?.relativePath || '.';
    const res = await api.execDevCommand(binary, args, cwd, confirmed);
    setRunningCmd(false);

    if (res.requiresConfirmation) {
      setPendingCmd({ binary, args, cwd });
      return;
    }

    if (res.ok) {
      setTerminalOutput(`$ ${res.command}\n\n${res.output || '(no output)'}`);
    } else {
      setTerminalOutput(`$ ${binary} ${args.join(' ')}\n\nError:\n${res.error}`);
    }
  };

  const handleDiagnose = async () => {
    if (!errorInput.trim()) return;
    setDiagnosing(true);
    const res = await api.diagnoseCode({
      errorText: errorInput,
      question: 'Identify the root cause and propose concrete fixes.',
    });
    setDiagnosing(false);
    setDiagnosis(res.ok ? res.analysis : res.error);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-[#0A0A0A]">Development Studio</h1>
          <p className="text-xs text-[#525252] mt-1">
            Inspect projects, execute authorized npm/git workflows, and diagnose build or runtime errors.
          </p>
        </div>
        <button
          type="button"
          onClick={() => api.launchApp('vscode', activeProject ? [activeProject.path] : [])}
          className="px-4 py-2 text-xs font-medium rounded-lg border border-black/15 bg-white text-[#0A0A0A] hover:bg-[#F7F7F7] flex items-center gap-2 whitespace-nowrap"
        >
          <ExternalLink className="w-3.5 h-3.5 text-black" />
          <span>Open in VS Code</span>
        </button>
      </div>

      {pendingCmd && (
        <div className="p-4 rounded-xl border border-black bg-[#F7F7F7] flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#0A0A0A]">
            Authorize execution of <span className="font-mono font-semibold">{pendingCmd.binary} {pendingCmd.args.join(' ')}</span>?
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const cmd = pendingCmd;
                setPendingCmd(null);
                runCommand(cmd.binary, cmd.args, true);
              }}
              className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-black text-white hover:bg-neutral-800"
            >
              Approve & Run
            </button>
            <button
              type="button"
              onClick={() => setPendingCmd(null)}
              className="px-3.5 py-1.5 text-xs rounded-md border border-black/20 bg-white text-[#0A0A0A]"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Projects & Scripts */}
        <div className="lg:col-span-5 space-y-5">
          <div className="border border-black/10 bg-[#F7F7F7] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Discovered Projects</h2>
            <div className="space-y-2">
              {projects.map((proj) => {
                const isSelected = activeProject?.path === proj.path;
                return (
                  <button
                    key={proj.path}
                    type="button"
                    onClick={() => setActiveProject(proj)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      isSelected
                        ? 'border-black bg-black text-white'
                        : 'border-black/10 bg-white text-[#0A0A0A] hover:bg-[#EFEFEF]'
                    }`}
                  >
                    <p className={`text-sm font-medium ${isSelected ? 'text-white' : 'text-[#0A0A0A]'}`}>{proj.name}</p>
                    <p className={`text-[11px] font-mono mt-0.5 ${isSelected ? 'text-white/75' : 'text-[#525252]'}`}>
                      {proj.dependenciesCount} dependencies · path: {proj.relativePath}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border border-black/10 bg-[#F7F7F7] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0A0A0A]">Git & NPM Actions</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={runningCmd}
                onClick={() => runCommand('git', ['status'])}
                className="px-3 py-1.5 text-xs rounded-md border border-black/15 bg-white text-[#0A0A0A] hover:bg-[#EFEFEF] flex items-center gap-1.5"
              >
                <GitBranch className="w-3.5 h-3.5 text-black" />
                <span>git status</span>
              </button>
              <button
                type="button"
                disabled={runningCmd}
                onClick={() => runCommand('git', ['log', '-n', '5', '--oneline'])}
                className="px-3 py-1.5 text-xs rounded-md border border-black/15 bg-white text-[#0A0A0A] hover:bg-[#EFEFEF]"
              >
                git log
              </button>
              {activeProject &&
                Object.keys(activeProject.scripts || {}).map((scriptName) => (
                  <button
                    key={scriptName}
                    type="button"
                    disabled={runningCmd || scriptName === 'dev' || scriptName === 'start'}
                    onClick={() => runCommand('npm', ['run', scriptName])}
                    title={scriptName === 'dev' || scriptName === 'start' ? 'Server is already running' : `Run npm run ${scriptName}`}
                    className="px-3 py-1.5 text-xs rounded-md border border-black/15 bg-white text-[#0A0A0A] hover:bg-[#EFEFEF] disabled:opacity-40 flex items-center gap-1.5"
                  >
                    <Play className="w-3 h-3 text-black" />
                    <span>npm run {scriptName}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>

        {/* Terminal Output & AI Error Diagnosis */}
        <div className="lg:col-span-7 space-y-5">
          <div className="border border-black/10 bg-white rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-black/10 bg-[#F7F7F7] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-mono text-[#0A0A0A]">
                <Terminal className="w-3.5 h-3.5 text-black" />
                <span>Command Output</span>
              </div>
              {runningCmd && <span className="text-xs font-mono text-black font-medium">Running...</span>}
            </div>
            <pre className="p-4 text-xs font-mono text-[#0A0A0A] bg-white min-h-[200px] max-h-[280px] overflow-auto whitespace-pre-wrap">
              {terminalOutput}
            </pre>
          </div>

          <div className="border border-black/10 bg-[#F7F7F7] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#0A0A0A]">AI Error & Code Diagnosis</h2>
              <button
                type="button"
                disabled={diagnosing || !errorInput.trim()}
                onClick={handleDiagnose}
                className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-black text-white hover:bg-neutral-800 disabled:opacity-35 flex items-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{diagnosing ? 'Analyzing...' : 'Diagnose'}</span>
              </button>
            </div>
            <textarea
              value={errorInput}
              onChange={(e) => setErrorInput(e.target.value)}
              placeholder="Paste stack trace, build error, or code snippet for J.A.R.V.I.S. to inspect..."
              rows={4}
              className="w-full bg-white border border-black/15 rounded-lg p-3 text-xs font-mono text-[#0A0A0A] placeholder:text-[#737373] focus:outline-none focus:border-black"
            />
            {diagnosis && (
              <div className="p-4 rounded-lg bg-white border border-black/10 text-xs text-[#0A0A0A] whitespace-pre-wrap leading-relaxed">
                {diagnosis}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
