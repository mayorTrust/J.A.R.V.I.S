import { eventBus } from '../backend/services/eventBus.js';

/**
 * J.A.R.V.I.S. MARK VII NEURAL CORE
 *
 * Single authority over Jarvis's cognitive state:
 *   IDLE -> LISTENING -> THINKING -> ACTING -> SPEAKING -> IDLE
 *
 * Features:
 * - Preemptible task execution via AbortSignal (user call always wins)
 * - Live streaming of cognitive reasoning steps & tool telemetry over SSE
 * - Tracks live thoughts, active task metadata, and reasoning depth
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
    this.liveTrace = [];
  }

  getStatus() {
    return {
      state: this.state,
      activeTask: this.activeTask
        ? {
            id: this.activeTask.id,
            label: this.activeTask.label,
            startedAt: this.activeTask.startedAt,
          }
        : null,
      liveTrace: this.liveTrace.slice(-8),
      lastCallAt: this.lastCallAt,
      lastInterrupt: this.lastInterrupt,
    };
  }

  setState(next, meta = {}) {
    if (this.state === next && !meta.force) return;
    const prev = this.state;
    this.state = next;
    eventBus.broadcast('core-state', {
      state: next,
      previous: prev,
      activeTask: this.activeTask
        ? { id: this.activeTask.id, label: this.activeTask.label }
        : null,
      ...meta,
    });
  }

  emitTrace(step) {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      ...step,
    };
    this.liveTrace = [...this.liveTrace.slice(-14), entry];
    eventBus.broadcast('core-trace', entry);
    return entry;
  }

  async run(label, fn) {
    if (this.activeTask) this.interrupt('superseded', { announce: false });

    const id = ++this.seq;
    const controller = new AbortController();
    const task = { id, label, controller, startedAt: new Date().toISOString(), abortReason: null };
    this.activeTask = task;
    this.liveTrace = [];
    this.setState(STATES.THINKING, { taskId: id, label, force: true });

    const isCurrent = () => this.activeTask?.id === id;
    const setPhase = (phase, detail = '') => {
      if (isCurrent() && (phase === STATES.THINKING || phase === STATES.ACTING)) {
        this.setState(phase, { taskId: id, detail, force: Boolean(detail) });
      }
    };
    const trace = (step) => {
      if (isCurrent()) return this.emitTrace({ taskId: id, ...step });
      return null;
    };

    try {
      const result = await fn({ signal: controller.signal, setPhase, isCurrent, trace });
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
        this.setState(STATES.IDLE, { taskId: id, force: true });
      }
    }
  }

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
      if (!this.activeTask) {
        this.setState(STATES.IDLE, { reason, force: true });
      }
    }
    return { interrupted: Boolean(task), reason };
  }

  call(source = 'unknown') {
    this.lastCallAt = new Date().toISOString();
    const result = this.interrupt('call');
    this.setState(STATES.LISTENING, { source, force: true });
    eventBus.broadcast('core-call', { source });
    return { ...result, status: this.getStatus() };
  }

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
