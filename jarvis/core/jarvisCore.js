import { eventBus } from '../backend/services/eventBus.js';

/**
 * J.A.R.V.I.S. CORE
 *
 * The single authority over what Jarvis is doing right now.
 *
 *   IDLE -> LISTENING -> THINKING -> ACTING -> SPEAKING -> IDLE
 *
 * Rules:
 *  - Only one task runs at a time. A newer task supersedes (aborts) the old one.
 *  - A "call" (wake word, hotkey, mic button) ALWAYS wins: it aborts the active
 *    task, tells every client to stop speaking, and moves to LISTENING.
 *  - Tasks receive an AbortSignal and must stop promptly when it fires.
 */

export const STATES = Object.freeze({
  IDLE: 'idle',
  LISTENING: 'listening',
  THINKING: 'thinking',
  ACTING: 'acting',
  SPEAKING: 'speaking',
});

const CLIENT_REPORTABLE = new Set([STATES.LISTENING, STATES.SPEAKING, STATES.IDLE]);

class JarvisCore {
  constructor() {
    this.state = STATES.IDLE;
    this.activeTask = null;
    this.seq = 0;
    this.lastCallAt = null;
    this.lastInterrupt = null;
  }

  getStatus() {
    return {
      state: this.state,
      activeTask: this.activeTask
        ? { id: this.activeTask.id, label: this.activeTask.label, startedAt: this.activeTask.startedAt }
        : null,
      lastCallAt: this.lastCallAt,
      lastInterrupt: this.lastInterrupt,
    };
  }

  setState(next, meta = {}) {
    if (this.state === next) return;
    const prev = this.state;
    this.state = next;
    eventBus.broadcast('core-state', { state: next, previous: prev, ...meta });
  }

  /**
   * Run a task. Any task already running is aborted (latest request wins).
   * fn receives { signal, setPhase, isCurrent }.
   * Resolves to the task result, or { interrupted: true, reason } if aborted.
   */
  async run(label, fn) {
    if (this.activeTask) this.interrupt('superseded', { announce: false });

    const id = ++this.seq;
    const controller = new AbortController();
    const task = { id, label, controller, startedAt: new Date().toISOString(), abortReason: null };
    this.activeTask = task;
    this.setState(STATES.THINKING, { taskId: id, label });

    const isCurrent = () => this.activeTask?.id === id;
    const setPhase = (phase) => {
      if (isCurrent() && (phase === STATES.THINKING || phase === STATES.ACTING)) {
        this.setState(phase, { taskId: id });
      }
    };

    try {
      const result = await fn({ signal: controller.signal, setPhase, isCurrent });
      if (controller.signal.aborted) {
        return { interrupted: true, reason: task.abortReason || 'interrupted' };
      }
      return result;
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError') {
        return { interrupted: true, reason: task.abortReason || 'interrupted' };
      }
      throw err;
    } finally {
      if (isCurrent()) {
        this.activeTask = null;
        this.setState(STATES.IDLE, { taskId: id });
      }
    }
  }

  /** Abort the active task and silence every client. */
  interrupt(reason = 'interrupt', { announce = true } = {}) {
    const task = this.activeTask;
    if (task) {
      task.abortReason = reason;
      this.activeTask = null;
      try {
        task.controller.abort();
      } catch {
        // ignore
      }
    }
    this.lastInterrupt = { reason, at: new Date().toISOString(), hadTask: Boolean(task) };
    if (announce) {
      eventBus.broadcast('core-interrupt', { reason, hadTask: Boolean(task) });
    }
    return { interrupted: Boolean(task), reason };
  }

  /** The user called Jarvis: abort everything, go straight to listening. */
  call(source = 'unknown') {
    this.lastCallAt = new Date().toISOString();
    const result = this.interrupt('call');
    this.setState(STATES.LISTENING, { source });
    eventBus.broadcast('core-call', { source });
    return { ...result, status: this.getStatus() };
  }

  /**
   * Clients (the UI, a wake-word daemon) report what they are doing.
   * Starting to listen counts as a call, so it preempts everything.
   */
  reportState(next, source = 'client') {
    if (!CLIENT_REPORTABLE.has(next)) {
      throw new Error(`State "${next}" cannot be reported by a client.`);
    }
    if (next === STATES.LISTENING) return this.call(source);
    if (this.activeTask) return { ignored: true, status: this.getStatus() };
    this.setState(next, { source });
    return { ignored: false, status: this.getStatus() };
  }
}

export const core = new JarvisCore();
