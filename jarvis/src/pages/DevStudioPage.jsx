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
          <h1 className="text-xl font-semibold text-[#D6D6D6]">Development Studio</h1>
          <p className="text-xs text-[#9B9A98] mt-1">
            Inspect projects, execute authorized npm/git workflows, and diagnose build or runtime errors.
          </p>
        </div>
        <button
          type="button"
          onClick={() => api.launchApp('vscode', activeProject ? [activeProject.path] : [])}
          className="px-4 py-2 text-xs font-medium rounded-lg border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center gap-2 whitespace-nowrap"
        >
          <ExternalLink className="w-3.5 h-3.5 text-[#9F654F]" />
          <span>Open in VS Code</span>
        </button>
      </div>

      {pendingCmd && (
        <div className="p-4 rounded-xl border border-[#9F654F]/60 bg-[#1E1915] flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#D6D6D6]">
            Authorize execution of <span className="font-mono">{pendingCmd.binary} {pendingCmd.args.join(' ')}</span>?
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const cmd = pendingCmd;
                setPendingCmd(null);
                runCommand(cmd.binary, cmd.args, true);
              }}
              className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#9F654F] text-[#11100D]"
            >
              Approve & Run
            </button>
            <button
              type="button"
              onClick={() => setPendingCmd(null)}
              className="px-3.5 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6]"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Projects & Scripts */}
        <div className="lg:col-span-5 space-y-5">
          <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#D6D6D6]">Discovered Projects</h2>
            <div className="space-y-2">
              {projects.map((proj) => (
                <button
                  key={proj.path}
                  type="button"
                  onClick={() => setActiveProject(proj)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    activeProject?.path === proj.path
                      ? 'border-[#9F654F]/50 bg-[#211D17]'
                      : 'border-[#D6D6D6]/10 bg-[#11100D] hover:bg-[#1A1713]'
                  }`}
                >
                  <p className="text-sm font-medium text-[#D6D6D6]">{proj.name}</p>
                  <p className="text-[11px] font-mono text-[#9B9A98] mt-0.5">
                    {proj.dependenciesCount} dependencies · path: {proj.relativePath}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#D6D6D6]">Git & NPM Actions</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={runningCmd}
                onClick={() => runCommand('git', ['status'])}
                className="px-3 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] flex items-center gap-1.5"
              >
                <GitBranch className="w-3.5 h-3.5 text-[#9F654F]" />
                <span>git status</span>
              </button>
              <button
                type="button"
                disabled={runningCmd}
                onClick={() => runCommand('git', ['log', '-n', '5', '--oneline'])}
                className="px-3 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16]"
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
                    className="px-3 py-1.5 text-xs rounded-md border border-[#D6D6D6]/15 text-[#D6D6D6] hover:bg-[#1E1B16] disabled:opacity-40 flex items-center gap-1.5"
                  >
                    <Play className="w-3 h-3 text-[#9F654F]" />
                    <span>npm run {scriptName}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>

        {/* Terminal Output & AI Error Diagnosis */}
        <div className="lg:col-span-7 space-y-5">
          <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-[#D6D6D6]/10 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-mono text-[#D6D6D6]">
                <Terminal className="w-3.5 h-3.5 text-[#9F654F]" />
                <span>Command Output</span>
              </div>
              {runningCmd && <span className="text-xs font-mono text-[#9F654F]">Running...</span>}
            </div>
            <pre className="p-4 text-xs font-mono text-[#D6D6D6] bg-[#11100D] min-h-[200px] max-h-[280px] overflow-auto whitespace-pre-wrap">
              {terminalOutput}
            </pre>
          </div>

          <div className="border border-[#D6D6D6]/10 bg-[#171512] rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#D6D6D6]">AI Error & Code Diagnosis</h2>
              <button
                type="button"
                disabled={diagnosing || !errorInput.trim()}
                onClick={handleDiagnose}
                className="px-3.5 py-1.5 text-xs font-medium rounded-md bg-[#9F654F] text-[#11100D] disabled:opacity-40 flex items-center gap-1.5"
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
              className="w-full bg-[#11100D] border border-[#D6D6D6]/15 rounded-lg p-3 text-xs font-mono text-[#D6D6D6] focus:outline-none focus:border-[#9F654F]"
            />
            {diagnosis && (
              <div className="p-4 rounded-lg bg-[#11100D] border border-[#D6D6D6]/10 text-xs text-[#D6D6D6] whitespace-pre-wrap leading-relaxed">
                {diagnosis}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
