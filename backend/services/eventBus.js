import { EventEmitter } from 'node:events';

class JarvisEventBus extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(50);
  }

  broadcast(type, payload = {}) {
    this.emit('jarvis-event', {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      payload,
      timestamp: new Date().toISOString(),
    });
  }
}

export const eventBus = new JarvisEventBus();
