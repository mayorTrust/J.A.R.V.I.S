# Roadmap

- [x] **Phase 0 — Lock down.** Loopback bind, token auth, Host/Origin checks.
- [x] **Phase 1 — Core.** State machine, abortable tasks, call/interrupt API, hotkey, Stop button, background-safe renderer.
- [ ] **Phase 2 — Always-on wake word.** Offline detector (e.g. Porcupine "Jarvis" or openWakeWord) in the main process or a sidecar; on detect, call `core.call('wake')`. Replaces browser SpeechRecognition.
- [ ] **Phase 3 — Provider router.** Groq -> Gemini -> Ollama with automatic failover (zero-cost hybrid).
- [ ] **Phase 4 — More tools.** Window management, keyboard/mouse automation, clipboard, screenshots, process control. Keep the confirmation tiers.
- [ ] **Phase 5 — Proactive mode.** Scheduler/event-bus triggers (reminders, battery, build finished).
