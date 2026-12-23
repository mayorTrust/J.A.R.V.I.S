# J.A.R.V.I.S. — Windows Desktop & Installation Guide

## Prerequisites
- **Node.js 22+** (required for built-in `node:sqlite`)
- **Windows 10 / 11 (x64)** for native PowerShell, system tray, and startup registry features
- **Google Gemini API Key** set in environment variable `GEMINI_API_KEY` (or via `.env` on local desktop)

## 1. Install Dependencies
```bash
npm install
```

To run or package as a native Windows Electron application:
```bash
npm install -D electron electron-builder
```

## 2. Environment Configuration
Copy `.env.example` to `.env` and configure your key:
```env
GEMINI_API_KEY="your-gemini-api-key"
PORT=3000
# Optional: restrict File Explorer & Dev Studio to a specific workspace root
JARVIS_WORKSPACE_ROOT="C:\\Users\\YourName\\Projects"
# Optional: local Ollama fallback when internet is unavailable
LOCAL_LLM_URL="http://127.0.0.1:11434/api/chat"
LOCAL_LLM_MODEL="llama3.2"
```

## 3. Running in Development
Start the web + local backend server:
```bash
npm run dev
```

Or launch the full Electron Windows desktop companion (starts Express + Vite + System Tray):
```bash
npm run build
npm run electron:start
```

## 4. Packaging a Windows Installer (.exe)
```bash
npm run electron:build
```
The Windows installer will be generated in `release/`.

## 5. Windows Auto-Launch & System Tray
- Enable **Start Automatically on Windows Boot** in **Settings** or from the **System Tray** menu.
- Press `Ctrl + Shift + J` anywhere on Windows to summon or hide J.A.R.V.I.S.
- Press `Ctrl + Alt + J` anywhere to **call** Jarvis: it stops whatever it is doing and starts listening.
- Closing the window keeps J.A.R.V.I.S. running quietly in the background tray; use **Quit J.A.R.V.I.S.** in the tray menu to exit completely.

## 6. Voice & Microphone Permissions
- Grant microphone access when prompted so Speech-to-Text, live audio reactivity, and wake-word detection (`"Hey JARVIS"`, `"JARVIS"`) can operate.
- When online, J.A.R.V.I.S. synthesizes natural British speech via Gemini 3.8 TTS (`gemini-3.8-flash-lite-tts`), automatically falling back to the Windows/Browser British English `speechSynthesis` voice if offline.
