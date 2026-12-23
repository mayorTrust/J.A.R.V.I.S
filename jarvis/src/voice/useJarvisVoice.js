import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../utils/api.js';

export function useJarvisVoice({ settings, onTranscriptReady }) {
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [availableVoices, setAvailableVoices] = useState([]);
  const [voiceError, setVoiceError] = useState('');

  const recognitionRef = useRef(null);
  const activeAudioRef = useRef(null);
  const audioCtxRef = useRef(null);
  const micStreamRef = useRef(null);
  const rafRef = useRef(null);
  const continuousWantedRef = useRef(false);
  const speakingPulseRef = useRef(null);

  // Tell the J.A.R.V.I.S. core what the UI is doing (fire-and-forget).
  const reportCore = useCallback((state) => {
    api.coreReport(state, 'ui').catch(() => {});
  }, []);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  // Load browser speech synthesis voices (prioritizing en-GB)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return;
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      setAvailableVoices(voices);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const stopMicMeter = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
    }
    setAudioLevel(0);
  }, []);

  const startMicMeter = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      micStreamRef.current = stream;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtx();
      }
      if (audioCtxRef.current.state === 'suspended') {
        await audioCtxRef.current.resume();
      }
      const source = audioCtxRef.current.createMediaStreamSource(stream);
      const analyser = audioCtxRef.current.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!micStreamRef.current) return;
        analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        const avg = sum / (dataArray.length * 255);
        setAudioLevel(Math.min(1, avg * 2.4));
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Microphone visualization is optional if browser blocks getUserMedia
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      window.speechSynthesis.cancel();
    }
    if (speakingPulseRef.current) {
      clearInterval(speakingPulseRef.current);
      speakingPulseRef.current = null;
    }
    setIsSpeaking(false);
    setAudioLevel(0);
  }, []);

  const speakWithBrowser = useCallback(
    (text) => {
      return new Promise((resolve) => {
        if (typeof window === 'undefined' || !window.speechSynthesis) {
          resolve();
          return;
        }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(text);
        const voices = window.speechSynthesis.getVoices();
        const preferred =
          voices.find((v) => v.name === settings?.voiceName) ||
          voices.find((v) => v.lang.toLowerCase() === 'en-gb' && /male|george|ryan|daniel|arthur/i.test(v.name)) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en-gb')) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en'));

        if (preferred) utterance.voice = preferred;
        utterance.lang = preferred?.lang || 'en-GB';
        utterance.rate = Number(settings?.speechRate || 1.0);
        utterance.volume = Number(settings?.speechVolume ?? 0.95);
        utterance.pitch = 0.96;

        setIsSpeaking(true);
        speakingPulseRef.current = setInterval(() => {
          setAudioLevel(0.28 + Math.random() * 0.45);
        }, 90);

        const cleanup = () => {
          if (speakingPulseRef.current) {
            clearInterval(speakingPulseRef.current);
            speakingPulseRef.current = null;
          }
          setIsSpeaking(false);
          setAudioLevel(0);
          resolve();
        };

        utterance.onend = cleanup;
        utterance.onerror = cleanup;
        window.speechSynthesis.speak(utterance);
      });
    },
    [settings?.speechRate, settings?.speechVolume, settings?.voiceName]
  );

  const speakInner = useCallback(
    async (clean) => {
      const engine = settings?.voiceEngine || 'hybrid';
      if (engine !== 'browser') {
        try {
          const ttsRes = await api.synthesizeTts(clean);
          if (ttsRes?.ok && !ttsRes.fallbackToBrowser && ttsRes.audioBase64) {
            const audio = new Audio(`data:${ttsRes.mimeType || 'audio/wav'};base64,${ttsRes.audioBase64}`);
            audio.volume = Math.max(0, Math.min(1, Number(settings?.speechVolume ?? 0.95)));
            audio.playbackRate = Math.max(0.75, Math.min(1.4, Number(settings?.speechRate || 1.0)));
            activeAudioRef.current = audio;

            setIsSpeaking(true);
            speakingPulseRef.current = setInterval(() => {
              setAudioLevel(0.32 + Math.random() * 0.52);
            }, 85);

            await new Promise((resolve) => {
              const done = () => {
                if (speakingPulseRef.current) {
                  clearInterval(speakingPulseRef.current);
                  speakingPulseRef.current = null;
                }
                activeAudioRef.current = null;
                setIsSpeaking(false);
                setAudioLevel(0);
                resolve();
              };
              audio.onended = done;
              audio.onpause = done;
              audio.onerror = done;
              audio.play().catch(done);
            });
            return;
          }
        } catch {
          // Fall back cleanly to browser British voice
        }
      }

      await speakWithBrowser(clean);
    },
    [settings?.speechRate, settings?.speechVolume, settings?.voiceEngine, speakWithBrowser]
  );

  const speak = useCallback(
    async (text) => {
      const clean = String(text || '').trim();
      if (!clean) return;
      stopSpeaking();
      reportCore('speaking');
      try {
        await speakInner(clean);
      } finally {
        // Do not clobber LISTENING if the user already called Jarvis again.
        if (!recognitionRef.current) reportCore('idle');
      }
    },
    [reportCore, speakInner, stopSpeaking]
  );

  const stopListening = useCallback(() => {
    continuousWantedRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    stopMicMeter();
    setIsListening(false);
    setInterimTranscript('');
    reportCore('idle');
  }, [stopMicMeter, reportCore]);

  const startListening = useCallback(
    (continuousOverride = null, opts = {}) => {
      setVoiceError('');
      if (!speechSupported) {
        setVoiceError('Speech recognition is unavailable in this browser. Please use text input or Chrome/Edge/Electron.');
        return;
      }

      // Interrupt any active speech when user activates mic
      stopSpeaking();
      // Calling Jarvis preempts whatever the core is doing (unless the call came FROM the core).
      if (!opts.fromCore) reportCore('listening');

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = new SpeechRec();
      const useContinuous =
        continuousOverride !== null ? continuousOverride : Boolean(settings?.continuousMode);
      continuousWantedRef.current = useContinuous;

      rec.lang = 'en-GB';
      rec.interimResults = true;
      rec.continuous = useContinuous;

      rec.onstart = () => {
        setIsListening(true);
        startMicMeter();
      };

      rec.onresult = (event) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const transcript = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalChunk += transcript;
          } else {
            interim += transcript;
          }
        }
        setInterimTranscript(interim.trim());

        if (finalChunk.trim()) {
          let spoken = finalChunk.trim();
          // Strip optional wake phrases when wakeWordEnabled is active in continuous mode
          if (settings?.wakeWordEnabled && useContinuous) {
            const phrases = Array.isArray(settings?.wakePhrases)
              ? settings.wakePhrases
              : ['hey jarvis', 'jarvis'];
            const lower = spoken.toLowerCase();
            const matched = phrases.find((p) => lower.includes(p.toLowerCase()));
            if (!matched) {
              setInterimTranscript('');
              return;
            }
            const regex = new RegExp(`^.*?(?:${phrases.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})[,:\\s]*`, 'i');
            spoken = spoken.replace(regex, '').trim() || 'Yes?';
          }
          setInterimTranscript('');
          onTranscriptReady?.(spoken);
        }
      };

      rec.onerror = (event) => {
        if (event.error !== 'no-speech' && event.error !== 'aborted') {
          setVoiceError(`Microphone error: ${event.error}`);
        }
        if (!continuousWantedRef.current) {
          stopMicMeter();
          setIsListening(false);
        }
      };

      rec.onend = () => {
        if (continuousWantedRef.current) {
          try {
            rec.start();
          } catch {
            stopMicMeter();
            setIsListening(false);
          }
        } else {
          stopMicMeter();
          setIsListening(false);
          setInterimTranscript('');
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch (err) {
        setVoiceError(err.message || 'Unable to start speech recognition.');
      }
    },
    [
      onTranscriptReady,
      settings?.continuousMode,
      settings?.wakePhrases,
      settings?.wakeWordEnabled,
      speechSupported,
      startMicMeter,
      stopMicMeter,
      stopSpeaking,
      reportCore,
    ]
  );

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    speechSupported,
    isListening,
    isSpeaking,
    interimTranscript,
    audioLevel,
    availableVoices,
    voiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
