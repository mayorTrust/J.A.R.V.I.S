# J.A.R.V.I.S. — Personal AI Desktop Companion

A Jarvis-style core for your PC: one brain that owns what the assistant is doing,
and always yields when you call it.

## Quick start

```bash
npm install
cp .env.example .env      # add GEMINI_API_KEY
npm run dev               # UI + core at http://127.0.0.1:3000
npm run core              # core only (no UI), for background use
npm run build && npm run electron:start   # desktop app with tray
```

Electron: `npm install -D electron electron-builder` first. Node 22+ required.

## How the core works

`core/jarvisCore.js` is the single authority over Jarvis's state:

```
IDLE -> LISTENING -> THINKING -> ACTING -> SPEAKING -> IDLE
```

- One task at a time. A newer command **supersedes** the running one.
- A **call** (hotkey, mic button, `POST /api/core/call`) **always wins**: it aborts the
  running task (the AbortSignal reaches the model request and stops before the next tool),
  silences speech everywhere, and moves to LISTENING.
- The core lives in the server/Electron main process, so it keeps running when the window is hidden.

### Core API (all under `/api/core`)

| Route | Purpose |
|---|---|
| `GET /state` | current state + active task |
| `POST /call` `{source}` | interrupt everything, start listening |
| `POST /interrupt` `{reason}` | stop without listening |
| `POST /report` `{state}` | clients report `listening` / `speaking` / `idle` |

Live events (`core-state`, `core-call`, `core-interrupt`) stream over `GET /api/events`.

### Shortcuts (Electron)

- `Ctrl+Alt+J` — call Jarvis from anywhere (interrupt + listen)
- `Ctrl+Shift+J` — show/hide the window

## Security

- Binds to `127.0.0.1` only. Do not set `JARVIS_HOST=0.0.0.0`: this API can run commands,
  write files and power off your PC.
- `/api` needs a per-boot token: an HttpOnly cookie for the UI, or the `X-Jarvis-Token`
  header for helper processes. The token is written to `~/.jarvis/token`.
- Loopback `Host` and same-origin `Origin` checks block DNS-rebinding and cross-site calls.
- Destructive tools still require your explicit confirmation.

## Known limits (see docs/ROADMAP.md)

- Wake word still uses browser `SpeechRecognition`. Inside Electron this can fail with a
  `network` error, and it needs the renderer alive. Phase 2 replaces it with an offline detector.
- A tool already executing (e.g. a running `npm` command) finishes; the interrupt stops
  everything before the next step.
- Verify the model IDs in `ai/jarvisEngine.js` and `voice/ttsService.js` exist for your key.
