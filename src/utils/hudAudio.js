/**
 * Pure Web Audio API Stark HUD Sound Synthesizer
 * Subtle, crisp Iron Man holographic audio cues (zero external files).
 */

let ctx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!ctx) ctx = new AudioCtx();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function playTone({ freq = 880, endFreq = null, duration = 0.09, type = 'sine', volume = 0.045, delay = 0 }) {
  try {
    const audio = getCtx();
    if (!audio) return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  } catch {
    // ignore autoplay restriction
  }
}

export const hudAudio = {
  click(enabled = true) {
    if (!enabled) return;
    playTone({ freq: 1120, endFreq: 1480, duration: 0.045, type: 'sine', volume: 0.028 });
  },
  transmit(enabled = true) {
    if (!enabled) return;
    playTone({ freq: 520, endFreq: 1040, duration: 0.09, type: 'triangle', volume: 0.04 });
    playTone({ freq: 1280, duration: 0.06, type: 'sine', volume: 0.025, delay: 0.06 });
  },
  complete(enabled = true) {
    if (!enabled) return;
    playTone({ freq: 740, duration: 0.07, type: 'sine', volume: 0.035 });
    playTone({ freq: 1110, duration: 0.11, type: 'sine', volume: 0.04, delay: 0.065 });
  },
  alert(enabled = true) {
    if (!enabled) return;
    playTone({ freq: 620, duration: 0.11, type: 'sawtooth', volume: 0.03 });
    playTone({ freq: 480, duration: 0.14, type: 'sawtooth', volume: 0.03, delay: 0.12 });
  },
  wake(enabled = true) {
    if (!enabled) return;
    playTone({ freq: 440, endFreq: 880, duration: 0.12, type: 'sine', volume: 0.045 });
    playTone({ freq: 880, endFreq: 1320, duration: 0.14, type: 'sine', volume: 0.04, delay: 0.09 });
  },
};
