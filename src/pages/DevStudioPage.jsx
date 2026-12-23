import { useEffect, useState } from 'react';
import { Play, GitBranch, Terminal, Sparkles, ExternalLink } from 'lucide-react';
import { api } from '../utils/api.js';

export function DevStudioPage() {
  const [projects, setProjects] = useState([]);
  const [activeProject, setActiveProject] = useState(null);
  const [terminalOutput, setTerminalOutput] = useState('STARK ENGINEERING CONSOLE // READY FOR AUTHORIZED COMMANDS.');
  const [runningCmd, setRunningCmd] = useState(false);
  const [pendingCmd, setPendingCmd] = useState(null);
  const [shellInput, setShellInput] = useState('');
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
      setPendingCmd({ type: 'dev', binary, args, cwd });
      return;
    }

    if (res.ok) {
      setTerminalOutput(`$ ${res.command}\n\n${res.output || '(no output)'}`);
    } else {
      setTerminalOutput(`$ ${binary} ${args.join(' ')}\n\nError:\n${res.error}`);
    }
  };

  const runCustomShell = async (command, confirmed = false) => {
    if (!command.trim()) return;
    setRunningCmd(true);
    const cwd = activeProject?.relativePath || '.';
    const res = await api.runSystemCommand(command.trim(), cwd, confirmed);
    setRunningCmd(false);

    if (res.requiresConfirmation) {
      setPendingCmd({ type: 'shell', command: command.trim(), cwd });
      return;
    }

    if (res.ok) {
      setTerminalOutput(`> ${res.command}\n\n${res.output || '(no output)'}`);
    } else {
      setTerminalOutput(`> ${command}\n\nError:\n${res.error}`);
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
          <h1 className="font-hud text-lg font-bold tracking-[0.18em] text-black uppercase">
            Development Studio
          </h1>
          <p className="text-xs text-[#525252] mt-1">
            Inspect projects, execute authorized git/npm/system commands, and diagnose runtime errors with J.A.R.V.I.S.
          </p>
        </div>
        <button
          type="button"
          onClick={() => api.launchApp('vscode', activeProject ? [activeProject.path] : [])}
          className="hud-btn-primary px-4 py-2 text-xs font-mono uppercase rounded-lg flex items-center gap-2 whitespace-nowrap"
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Open in VS Code</span>
        </button>
      </div>

      {pendingCmd && (
        <div className="p-4 rounded-xl hud-panel hud-panel-amber flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#0A0A0A]">
            Authorize execution of{' '}
            <span className="font-mono font-bold text-black">
              {pendingCmd.type === 'shell'
                ? pendingCmd.command
                : `${pendingCmd.binary} ${pendingCmd.args.join(' ')}`}
            </span>
            ?
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const cmd = pendingCmd;
                setPendingCmd(null);
                if (cmd.type === 'shell') runCustomShell(cmd.command, true);
                else runCommand(cmd.binary, cmd.args, true);
              }}
              className="hud-btn-primary px-3.5 py-1.5 text-xs font-mono uppercase rounded-md"
            >
              Authorize &amp; Run
            </button>
            <button
              type="button"
              onClick={() => setPendingCmd(null)}
              className="hud-btn-ghost px-3.5 py-1.5 text-xs font-mono uppercase rounded-md"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Projects & Scripts */}
        <div className="lg:col-span-5 space-y-5">
          <div className="hud-panel rounded-xl p-5 space-y-3">
            <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
              Discovered Projects
            </h2>
            <div className="space-y-2">
              {projects.map((proj) => {
                const isSelected = activeProject?.path === proj.path;
                return (
                  <button
                    key={proj.path}
                    type="button"
                    onClick={() => setActiveProject(proj)}
                    className={`w-full text-left p-3 rounded-lg border transition-all ${
                      isSelected
                        ? 'border-black bg-black text-white shadow-sm'
                        : 'border-black/12 bg-[#FAFAFA] text-[#171717] hover:border-black'
                    }`}
                  >
                    <p className="text-sm font-medium">{proj.name}</p>
                    <p
                      className={`text-[11px] font-mono mt-0.5 ${
                        isSelected ? 'text-white/75' : 'text-[#737373]'
                      }`}
                    >
                      {proj.dependenciesCount} dependencies · path: {proj.relativePath}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="hud-panel rounded-xl p-5 space-y-3">
            <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
              Git &amp; NPM Workflows
            </h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={runningCmd}
                onClick={() => runCommand('git', ['status'])}
                className="hud-btn-ghost px-3 py-1.5 text-xs font-mono rounded-md flex items-center gap-1.5"
              >
                <GitBranch className="w-3.5 h-3.5 text-black" />
                <span>git status</span>
              </button>
              <button
                type="button"
                disabled={runningCmd}
                onClick={() => runCommand('git', ['log', '-n', '5', '--oneline'])}
                className="hud-btn-ghost px-3 py-1.5 text-xs font-mono rounded-md"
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
                    title={
                      scriptName === 'dev' || scriptName === 'start'
                        ? 'Server is already running'
                        : `Run npm run ${scriptName}`
                    }
                    className="hud-btn-ghost px-3 py-1.5 text-xs font-mono rounded-md disabled:opacity-35 flex items-center gap-1.5"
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
          <div className="hud-panel rounded-xl overflow-hidden">
            <div className="px-5 py-3 border-b border-black/10 bg-[#FAFAFA] flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-mono font-semibold text-black">
                <Terminal className="w-3.5 h-3.5" />
                <span>STARK SHELL OUTPUT</span>
              </div>
              {runningCmd && <span className="text-xs font-mono text-black font-semibold">EXECUTING...</span>}
            </div>
            <pre className="p-4 text-xs font-mono text-[#171717] bg-[#FAFAFA] min-h-[200px] max-h-[280px] overflow-auto whitespace-pre-wrap">
              {terminalOutput}
            </pre>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runCustomShell(shellInput);
                setShellInput('');
              }}
              className="p-3 border-t border-black/10 bg-white flex gap-2"
            >
              <input
                type="text"
                value={shellInput}
                onChange={(e) => setShellInput(e.target.value)}
                placeholder="Run PowerShell / Bash command (authorization gated)..."
                className="flex-1 hud-input rounded-md px-3 py-1.5 text-xs font-mono"
              />
              <button
                type="submit"
                disabled={runningCmd || !shellInput.trim()}
                className="hud-btn-primary px-3 py-1.5 text-xs font-mono uppercase rounded-md disabled:opacity-35"
              >
                Run
              </button>
            </form>
          </div>

          <div className="hud-panel rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-hud text-xs font-bold tracking-[0.16em] text-black uppercase">
                AI Error &amp; Code Diagnostics
              </h2>
              <button
                type="button"
                disabled={diagnosing || !errorInput.trim()}
                onClick={handleDiagnose}
                className="hud-btn-primary px-3.5 py-1.5 text-xs font-mono uppercase rounded-md disabled:opacity-35 flex items-center gap-1.5"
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
              className="w-full hud-input rounded-lg p-3 text-xs font-mono"
            />
            {diagnosis && (
              <div className="p-4 rounded-lg bg-[#FAFAFA] border border-black/15 text-xs text-[#0A0A0A] whitespace-pre-wrap leading-relaxed">
                {diagnosis}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
