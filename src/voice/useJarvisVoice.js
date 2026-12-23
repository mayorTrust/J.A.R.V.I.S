import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../utils/api.js';

/**
 * Strips markdown, raw URLs, code blocks, and HUD glyphs so voice output
 * sounds crisp, human, and natural instead of reading punctuation aloud.
 */
function cleanTextForSpeech(rawText) {
  let text = String(rawText || '');
  text = text.replace(/```[\s\S]*?```/g, ' Code snippet shown on screen. ');
  text = text.replace(/\[(?:Routed via|Executed via|Interrupted)[^\]]*\]/gi, '');
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1');
  text = text.replace(/https?:\/\/[^\s)]+/gi, '');
  text = text.replace(/[`*_~#>]+/g, ' ');
  text = text.replace(/[•▸▪▫●◆◇—–|]/g, ', ');
  text = text.replace(/\s+/g, ' ').replace(/,\s*,+/g, ',').trim();
  return text;
}

/**
 * Splits long text into natural sentence chunks (~180-220 chars) so browser
 * SpeechSynthesis never hits the Chromium ~15s silent cutoff bug.
 */
function splitIntoSpeechChunks(text, maxLen = 200) {
  const sentences = text.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [text];
  const chunks = [];
  let current = '';

  for (const rawSentence of sentences) {
    const sentence = rawSentence.trim();
    if (!sentence) continue;
    if ((current + ' ' + sentence).trim().length <= maxLen) {
      current = (current + ' ' + sentence).trim();
    } else {
      if (current) chunks.push(current);
      if (sentence.length <= maxLen) {
        current = sentence;
      } else {
        // Split very long clause by comma/space
        const parts = sentence.split(/,\s+/);
        let sub = '';
        for (const p of parts) {
          if ((sub + ', ' + p).length <= maxLen) {
            sub = sub ? `${sub}, ${p}` : p;
          } else {
            if (sub) chunks.push(sub);
            sub = p;
          }
        }
        current = sub;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function selectBestBrowserVoice(voices, preferredName = '') {
  if (!voices?.length) return null;
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }
  // Prefer high-clarity natural British male voices, then any British voice, then natural English
  return (
    voices.find((v) => /en[-_]gb/i.test(v.lang) && /natural|neural|ryan|george|daniel|arthur|google uk english male/i.test(v.name)) ||
    voices.find((v) => /en[-_]gb/i.test(v.lang) && /male/i.test(v.name)) ||
    voices.find((v) => /en[-_]gb/i.test(v.lang)) ||
    voices.find((v) => /^en/i.test(v.lang) && /natural|neural|google/i.test(v.name)) ||
    voices.find((v) => /^en/i.test(v.lang)) ||
    voices[0]
  );
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function pickSupportedRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

export function useJarvisVoice({ settings, onTranscriptReady }) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);
  const [availableVoices, setAvailableVoices] = useState([]);
  const [microphones, setMicrophones] = useState([]);
  const [activeSttMode, setActiveSttMode] = useState('browser');
  const [voiceError, setVoiceError] = useState('');
  const [handsFree, setHandsFree] = useState(Boolean(settings?.continuousMode));

  const recognitionRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const activeAudioRef = useRef(null);
  const audioCtxRef = useRef(null);
  const micStreamRef = useRef(null);
  const rafRef = useRef(null);
  const speakingPulseRef = useRef(null);
  const speechKeepaliveRef = useRef(null);
  const activeUtteranceRef = useRef(null);
  const speechSeqRef = useRef(0);
  const continuousWantedRef = useRef(false);
  const pausedForSpeechRef = useRef(false);
  const restartTimerRef = useRef(null);
  const errorBackoffRef = useRef(0);
  const onTranscriptRef = useRef(onTranscriptReady);
  const settingsRef = useRef(settings);

  useEffect(() => {
    onTranscriptRef.current = onTranscriptReady;
  }, [onTranscriptReady]);

  useEffect(() => {
    settingsRef.current = settings;
    if (typeof settings?.continuousMode === 'boolean') {
      setHandsFree(settings.continuousMode);
    }
  }, [settings]);

  const browserSpeechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const neuralMicSupported =
    typeof window !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  const speechSupported = browserSpeechSupported || neuralMicSupported;

  // Load browser speech synthesis voices (with retries for Chrome async voice loading)
  useEffect(() => {
    if (typeof window === 'undefined' || !window.speechSynthesis) return undefined;
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      if (voices.length) setAvailableVoices(voices);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    const retry = setTimeout(loadVoices, 400);
    return () => {
      clearTimeout(retry);
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const refreshMicrophones = useCallback(async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) return;
      const devices = await navigator.mediaDevices.enumerateDevices();
      const inputs = devices
        .filter((d) => d.kind === 'audioinput')
        .map((d, i) => ({
          deviceId: d.deviceId,
          label: d.label || `Microphone ${i + 1}`,
        }));
      setMicrophones(inputs);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshMicrophones();
  }, [refreshMicrophones]);

  const ensureAudioContext = useCallback(async () => {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      await audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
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

  const openMicStream = useCallback(async () => {
    const deviceId = settingsRef.current?.micDeviceId;
    const audioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      refreshMicrophones();
      return stream;
    } catch (err) {
      // If exact deviceId failed (unplugged), fall back to default mic
      if (deviceId) {
        return await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      }
      throw err;
    }
  }, [refreshMicrophones]);

  const attachAudioMeter = useCallback(
    async (stream, { onSilence } = {}) => {
      try {
        const audioCtx = await ensureAudioContext();
        if (!audioCtx) return;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        const timeData = new Uint8Array(analyser.fftSize);

        let heardVoice = false;
        let silenceStartedAt = 0;
        const startedAt = Date.now();

        const tick = () => {
          if (!micStreamRef.current) return;
          analyser.getByteTimeDomainData(timeData);
          let sumSq = 0;
          for (let i = 0; i < timeData.length; i++) {
            const norm = (timeData[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / timeData.length);
          const level = Math.min(1, rms * 5.2);
          setAudioLevel(level);

          // Automatic VAD silence stop for Neural Recorder mode
          if (onSilence) {
            const now = Date.now();
            if (rms > 0.025) {
              heardVoice = true;
              silenceStartedAt = 0;
            } else if (heardVoice) {
              if (!silenceStartedAt) silenceStartedAt = now;
              else if (now - silenceStartedAt > 1550) {
                onSilence();
                return;
              }
            } else if (now - startedAt > 9000) {
              // No speech heard after 9s
              onSilence();
              return;
            }
          }

          rafRef.current = requestAnimationFrame(tick);
        };
        tick();
      } catch {
        // meter optional
      }
    },
    [ensureAudioContext]
  );

  // Cleanly stop only the active speech output without disturbing hands-free intent
  const stopSpeaking = useCallback(() => {
    speechSeqRef.current += 1;
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
        activeAudioRef.current.src = '';
      } catch {
        // ignore
      }
      activeAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    activeUtteranceRef.current = null;
    if (speakingPulseRef.current) {
      clearInterval(speakingPulseRef.current);
      speakingPulseRef.current = null;
    }
    if (speechKeepaliveRef.current) {
      clearInterval(speechKeepaliveRef.current);
      speechKeepaliveRef.current = null;
    }
    setIsSpeaking(false);
    setAudioLevel(0);
  }, []);

  const stopAllInputInternal = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (recognitionRef.current) {
      const rec = recognitionRef.current;
      recognitionRef.current = null;
      try {
        rec.onend = null;
        rec.onerror = null;
        rec.stop();
      } catch {
        // ignore
      }
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    stopMicMeter();
    setIsListening(false);
    setInterimTranscript('');
  }, [stopMicMeter]);

  // Ref to startListening so speak() can cleanly resume hands-free listening after J.A.R.V.I.S. finishes speaking
  const startListeningRef = useRef(null);

  const speakWithBrowser = useCallback(
    async (cleanText, seq) => {
      if (typeof window === 'undefined' || !window.speechSynthesis) return;
      const chunks = splitIntoSpeechChunks(cleanText, 200);
      if (!chunks.length) return;

      const s = settingsRef.current || {};
      const voices = window.speechSynthesis.getVoices();
      const preferred = selectBestBrowserVoice(voices, s.voiceName);
      const rate = Math.max(0.7, Math.min(1.45, Number(s.speechRate || 1.0)));
      const volume = Math.max(0.1, Math.min(1, Number(s.speechVolume ?? 0.95)));

      setIsSpeaking(true);
      let phase = 0;
      speakingPulseRef.current = setInterval(() => {
        phase += 0.45;
        setAudioLevel(0.26 + Math.abs(Math.sin(phase)) * 0.36 + Math.random() * 0.12);
      }, 75);

      // Chrome/Edge keepalive so long utterances never stall silently
      speechKeepaliveRef.current = setInterval(() => {
        if (window.speechSynthesis.speaking && !window.speechSynthesis.paused) {
          window.speechSynthesis.pause();
          window.speechSynthesis.resume();
        }
      }, 10000);

      try {
        for (const chunk of chunks) {
          if (speechSeqRef.current !== seq) break;
          await new Promise((resolve) => {
            const utterance = new SpeechSynthesisUtterance(chunk);
            activeUtteranceRef.current = utterance;
            if (preferred) utterance.voice = preferred;
            utterance.lang = preferred?.lang || 'en-GB';
            utterance.rate = rate;
            utterance.volume = volume;
            utterance.pitch = 0.95;

            const done = () => {
              activeUtteranceRef.current = null;
              resolve();
            };
            utterance.onend = done;
            utterance.onerror = done;
            window.speechSynthesis.speak(utterance);
          });
        }
      } finally {
        if (speakingPulseRef.current) {
          clearInterval(speakingPulseRef.current);
          speakingPulseRef.current = null;
        }
        if (speechKeepaliveRef.current) {
          clearInterval(speechKeepaliveRef.current);
          speechKeepaliveRef.current = null;
        }
        if (speechSeqRef.current === seq) {
          setIsSpeaking(false);
          setAudioLevel(0);
        }
      }
    },
    []
  );

  const playAudioBase64 = useCallback(
    async (base64, mimeType, seq) => {
      const s = settingsRef.current || {};
      const volume = Math.max(0.1, Math.min(1, Number(s.speechVolume ?? 0.95)));
      const rate = Math.max(0.75, Math.min(1.4, Number(s.speechRate || 1.0)));

      // Decode & play through Web Audio API for true voice-reactive Arc-Reactor animation + crisp playback
      const audioCtx = await ensureAudioContext();
      if (audioCtx) {
        try {
          const binary = atob(base64);
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

          const audioBuffer = await audioCtx.decodeAudioData(bytes.buffer.slice(0));
          if (speechSeqRef.current !== seq) return true;

          const source = audioCtx.createBufferSource();
          source.buffer = audioBuffer;
          source.playbackRate.value = rate;

          const gainNode = audioCtx.createGain();
          gainNode.gain.value = volume;

          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 128;

          source.connect(analyser);
          analyser.connect(gainNode);
          gainNode.connect(audioCtx.destination);

          activeAudioRef.current = {
            pause: () => {
              try {
                source.stop();
              } catch {
                // ignore
              }
            },
            set src(_) {},
          };

          const dataArr = new Uint8Array(analyser.frequencyBinCount);
          setIsSpeaking(true);

          let animActive = true;
          const animate = () => {
            if (!animActive || speechSeqRef.current !== seq) return;
            analyser.getByteFrequencyData(dataArr);
            let sum = 0;
            for (let i = 0; i < dataArr.length; i++) sum += dataArr[i];
            setAudioLevel(Math.min(1, (sum / (dataArr.length * 255)) * 2.6));
            requestAnimationFrame(animate);
          };
          animate();

          await new Promise((resolve) => {
            source.onended = () => {
              animActive = false;
              activeAudioRef.current = null;
              if (speechSeqRef.current === seq) {
                setIsSpeaking(false);
                setAudioLevel(0);
              }
              resolve();
            };
            source.start(0);
          });
          return true;
        } catch {
          // Fall back to standard HTMLAudioElement below
        }
      }

      const audio = new Audio(`data:${mimeType || 'audio/wav'};base64,${base64}`);
      audio.volume = volume;
      audio.playbackRate = rate;
      activeAudioRef.current = audio;

      setIsSpeaking(true);
      speakingPulseRef.current = setInterval(() => {
        setAudioLevel(0.3 + Math.random() * 0.45);
      }, 85);

      return await new Promise((resolve) => {
        const done = (ok) => {
          if (speakingPulseRef.current) {
            clearInterval(speakingPulseRef.current);
            speakingPulseRef.current = null;
          }
          activeAudioRef.current = null;
          if (speechSeqRef.current === seq) {
            setIsSpeaking(false);
            setAudioLevel(0);
          }
          resolve(ok);
        };
        audio.onended = () => done(true);
        audio.onerror = () => done(false);
        audio.play().catch(() => done(false));
      });
    },
    [ensureAudioContext]
  );

  const speak = useCallback(
    async (text) => {
      const clean = cleanTextForSpeech(text);
      if (!clean) return;

      // Echo prevention: if currently listening in hands-free mode, pause mic while J.A.R.V.I.S. speaks!
      const wasContinuousListening = Boolean(continuousWantedRef.current && (recognitionRef.current || isListening));
      if (wasContinuousListening) {
        pausedForSpeechRef.current = true;
        stopAllInputInternal();
      }

      stopSpeaking();
      const seq = speechSeqRef.current;
      api.reportCoreState('speaking', 'ui').catch(() => {});

      try {
        const engine = settingsRef.current?.voiceEngine || 'hybrid';
        let playedNeural = false;

        if (engine !== 'browser') {
          try {
            const ttsRes = await api.synthesizeTts(clean);
            if (speechSeqRef.current !== seq) return;
            if (ttsRes?.ok && !ttsRes.fallbackToBrowser && ttsRes.audioBase64) {
              playedNeural = await playAudioBase64(ttsRes.audioBase64, ttsRes.mimeType, seq);
            }
          } catch {
            playedNeural = false;
          }
        }

        if (!playedNeural && speechSeqRef.current === seq) {
          await speakWithBrowser(clean, seq);
        }
      } finally {
        if (speechSeqRef.current === seq) {
          api.reportCoreState('idle', 'ui').catch(() => {});
          // Seamlessly resume hands-free listening after a brief echo cooldown!
          if (pausedForSpeechRef.current && continuousWantedRef.current) {
            pausedForSpeechRef.current = false;
            setTimeout(() => {
              if (continuousWantedRef.current && !recognitionRef.current) {
                startListeningRef.current?.(true, { silentResume: true });
              }
            }, 350);
          }
        }
      }
    },
    [isListening, playAudioBase64, speakWithBrowser, stopAllInputInternal, stopSpeaking]
  );

  const deliverTranscript = useCallback((rawSpoken, { requireWakeWord = false } = {}) => {
    let spoken = String(rawSpoken || '').trim();
    if (!spoken) return;

    const s = settingsRef.current || {};
    if (requireWakeWord && s.wakeWordEnabled) {
      const phrases = Array.isArray(s.wakePhrases) && s.wakePhrases.length
        ? s.wakePhrases
        : ['hey jarvis', 'jarvis'];
      const lower = spoken.toLowerCase();
      const matched = phrases.find((p) => lower.includes(p.toLowerCase()));
      if (!matched) {
        setInterimTranscript('');
        return;
      }
      const regex = new RegExp(
        `^.*?(?:${phrases.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})[,:\\s]*`,
        'i'
      );
      spoken = spoken.replace(regex, '').trim() || 'Yes?';
    }

    setInterimTranscript('');
    onTranscriptRef.current?.(spoken);
  }, []);

  // Neural Audio Recorder fallback (works in Firefox, Electron, Brave, or when Web Speech fails)
  const startNeuralRecording = useCallback(async () => {
    setVoiceError('');
    if (!neuralMicSupported) {
      setVoiceError('Microphone recording is unavailable in this browser context.');
      return;
    }

    setActiveSttMode('neural');
    stopSpeaking();
    stopAllInputInternal();

    try {
      const stream = await openMicStream();
      micStreamRef.current = stream;
      const mimeType = pickSupportedRecorderMime();
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordedChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (evt) => {
        if (evt.data && evt.data.size > 0) {
          recordedChunksRef.current.push(evt.data);
        }
      };

      recorder.onstop = async () => {
        mediaRecorderRef.current = null;
        stopMicMeter();
        setIsListening(false);
        setInterimTranscript('');

        const chunks = recordedChunksRef.current;
        recordedChunksRef.current = [];
        if (!chunks.length) return;

        const blob = new Blob(chunks, { type: mimeType || 'audio/webm' });
        if (blob.size < 1200) return; // ignore accidental ultra-short tap

        setIsTranscribing(true);
        try {
          const dataUrl = await blobToBase64(blob);
          const lang = settingsRef.current?.sttLang || navigator.language || 'en-US';
          const res = await api.transcribeStt(dataUrl, blob.type || 'audio/webm', lang);
          if (res.ok && res.transcript) {
            deliverTranscript(res.transcript, { requireWakeWord: false });
          } else if (!res.ok) {
            setVoiceError(res.error || 'Could not transcribe audio.');
          }
        } catch (err) {
          setVoiceError(`Transcription error: ${err.message}`);
        } finally {
          setIsTranscribing(false);
        }
      };

      setIsListening(true);
      setInterimTranscript('Listening (Neural Mic)... speak clearly, pause when done');
      recorder.start(250);
      attachAudioMeter(stream, {
        onSilence: () => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
            mediaRecorderRef.current.stop();
          }
        },
      });
    } catch (err) {
      stopMicMeter();
      setIsListening(false);
      if (err?.name === 'NotAllowedError') {
        setVoiceError('Microphone permission denied. Please allow mic access in your browser address bar.');
      } else if (err?.name === 'NotFoundError') {
        setVoiceError('No microphone detected on this device.');
      } else {
        setVoiceError(err.message || 'Unable to access microphone.');
      }
    }
  }, [attachAudioMeter, deliverTranscript, neuralMicSupported, openMicStream, stopAllInputInternal, stopMicMeter, stopSpeaking]);

  const stopListening = useCallback(() => {
    continuousWantedRef.current = false;
    pausedForSpeechRef.current = false;
    stopAllInputInternal();
    api.reportCoreState('idle', 'ui').catch(() => {});
  }, [stopAllInputInternal]);

  const startListening = useCallback(
    (continuousOverride = null, opts = {}) => {
      setVoiceError('');
      const s = settingsRef.current || {};
      const preferredStt = opts.forceMode || s.sttEngine || 'auto';
      const useContinuous =
        continuousOverride !== null ? Boolean(continuousOverride) : Boolean(handsFree);

      // If Neural STT is forced OR Browser SpeechRecognition isn't supported, use Neural Recorder!
      if (preferredStt === 'neural' || !browserSpeechSupported) {
        if (neuralMicSupported) {
          continuousWantedRef.current = false;
          startNeuralRecording();
          return;
        }
        setVoiceError('Voice input is unavailable in this browser. Please allow microphone access or use Chrome/Edge.');
        return;
      }

      // Interrupt any active speech immediately (barge-in)
      if (!opts.silentResume) {
        stopSpeaking();
        api.callCore('mic').catch(() => {});
      }

      stopAllInputInternal();
      setActiveSttMode('browser');
      continuousWantedRef.current = useContinuous;
      pausedForSpeechRef.current = false;

      const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      const rec = new SpeechRec();
      rec.lang = s.sttLang || (typeof navigator !== 'undefined' ? navigator.language : 'en-US') || 'en-US';
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      rec.continuous = useContinuous;

      let latestInterim = '';
      let silenceCommitTimer = null;

      const clearSilenceTimer = () => {
        if (silenceCommitTimer) {
          clearTimeout(silenceCommitTimer);
          silenceCommitTimer = null;
        }
      };

      rec.onstart = () => {
        errorBackoffRef.current = 0;
        setIsListening(true);
        // Open lightweight visual mic meter (non-fatal if blocked)
        openMicStream()
          .then((stream) => {
            if (!recognitionRef.current) {
              stream.getTracks().forEach((t) => t.stop());
              return;
            }
            micStreamRef.current = stream;
            attachAudioMeter(stream);
          })
          .catch(() => {});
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

        latestInterim = interim.trim();
        setInterimTranscript(latestInterim);
        clearSilenceTimer();

        if (finalChunk.trim()) {
          latestInterim = '';
          deliverTranscript(finalChunk.trim(), { requireWakeWord: useContinuous });
          if (!useContinuous) {
            try {
              rec.stop();
            } catch {
              // ignore
            }
          }
        } else if (latestInterim && !useContinuous) {
          // If user finishes speaking and browser takes too long to mark isFinal, commit cleanly after 1.6s pause
          silenceCommitTimer = setTimeout(() => {
            if (latestInterim && recognitionRef.current === rec) {
              const captured = latestInterim;
              latestInterim = '';
              try {
                rec.stop();
              } catch {
                // ignore
              }
              deliverTranscript(captured, { requireWakeWord: false });
            }
          }, 1650);
        }
      };

      rec.onerror = (event) => {
        clearSilenceTimer();
        const err = event.error;

        // Auto-failover to Neural Mic Recorder when browser SpeechRecognition hits network/service errors!
        if ((err === 'network' || err === 'service-not-allowed') && preferredStt === 'auto' && neuralMicSupported) {
          continuousWantedRef.current = false;
          stopAllInputInternal();
          setVoiceError('Browser speech server unreachable — switched automatically to Neural Mic mode.');
          setTimeout(() => startNeuralRecording(), 200);
          return;
        }

        if (err === 'not-allowed') {
          continuousWantedRef.current = false;
          setVoiceError('Microphone access blocked. Click the lock/mic icon in your browser bar to allow microphone.');
          stopAllInputInternal();
          return;
        }
        if (err === 'audio-capture') {
          continuousWantedRef.current = false;
          setVoiceError('No working microphone found. Check your system input device.');
          stopAllInputInternal();
          return;
        }
        if (err !== 'no-speech' && err !== 'aborted') {
          setVoiceError(`Voice input notice: ${err}`);
        }
        if (!continuousWantedRef.current) {
          stopMicMeter();
          setIsListening(false);
        }
      };

      rec.onend = () => {
        clearSilenceTimer();
        if (recognitionRef.current !== rec) return;
        recognitionRef.current = null;

        // If continuous/hands-free is active and not paused for J.A.R.V.I.S. speech, restart with gentle backoff
        if (continuousWantedRef.current && !pausedForSpeechRef.current) {
          const delay = Math.min(2000, 220 + errorBackoffRef.current * 250);
          errorBackoffRef.current += 1;
          restartTimerRef.current = setTimeout(() => {
            if (continuousWantedRef.current && !pausedForSpeechRef.current) {
              startListeningRef.current?.(true, { silentResume: true });
            }
          }, delay);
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
        recognitionRef.current = null;
        setVoiceError(err.message || 'Unable to start voice recognition.');
      }
    },
    [
      attachAudioMeter,
      browserSpeechSupported,
      deliverTranscript,
      handsFree,
      neuralMicSupported,
      openMicStream,
      startNeuralRecording,
      stopAllInputInternal,
      stopMicMeter,
      stopSpeaking,
    ]
  );

  useEffect(() => {
    startListeningRef.current = startListening;
  }, [startListening]);

  const toggleHandsFree = useCallback(() => {
    setHandsFree((prev) => {
      const next = !prev;
      if (next) {
        startListeningRef.current?.(true);
      } else {
        stopListening();
      }
      return next;
    });
  }, [stopListening]);

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, [stopListening, stopSpeaking]);

  return {
    speechSupported,
    browserSpeechSupported,
    neuralMicSupported,
    isListening,
    isTranscribing,
    isSpeaking,
    handsFree,
    activeSttMode,
    interimTranscript,
    audioLevel,
    availableVoices,
    microphones,
    voiceError,
    startListening,
    startNeuralRecording,
    stopListening,
    toggleHandsFree,
    speak,
    stopSpeaking,
    refreshMicrophones,
  };
}
