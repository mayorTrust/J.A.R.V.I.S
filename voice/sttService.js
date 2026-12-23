import { getGeminiClient, hasGeminiKey, hasGroqKey, resolveGeminiModel } from '../ai/geminiClient.js';
import { getAllSettings, logActivity } from '../database/db.js';
import { checkInternetConnectivity } from '../windows/windowsAgent.js';

/**
 * Neural Speech-to-Text Service
 * Provides crystal-clear audio transcription when Browser SpeechRecognition
 * is unavailable (Firefox, Electron, network errors) or when Neural STT mode is chosen.
 * Supports Groq Whisper (whisper-large-v3-turbo) and Google Gemini Audio.
 */
export async function transcribeAudioBuffer({ audioBase64, mimeType = 'audio/webm', language = '' }) {
  const cleanB64 = String(audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanB64) {
    return { ok: false, error: 'Audio payload is empty.' };
  }

  const net = await checkInternetConnectivity();
  if (!net.online) {
    return { ok: false, error: 'Internet connection required for neural audio transcription.' };
  }

  const settings = getAllSettings();
  const lang = language || settings.sttLang || 'en';

  // 1. Prefer Groq Whisper if GROQ_API_KEY is configured (ultra-fast, hyper-accurate)
  if (hasGroqKey()) {
    try {
      const buf = Buffer.from(cleanB64, 'base64');
      const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm';
      const form = new FormData();
      form.append('file', new Blob([buf], { type: mimeType }), `voice.${ext}`);
      form.append('model', 'whisper-large-v3-turbo');
      form.append('language', lang.split('-')[0]);
      form.append('response_format', 'json');

      const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
        body: form,
        signal: AbortSignal.timeout(20000),
      });
      if (res.ok) {
        const data = await res.json();
        const transcript = String(data.text || '').trim();
        logActivity({
          category: 'voice',
          action: 'Transcribed speech via Groq Whisper',
          tier: 'read_only',
          target: 'whisper-large-v3-turbo',
          status: 'completed',
          details: transcript.slice(0, 120),
        });
        return { ok: true, transcript, engine: 'groq-whisper' };
      }
    } catch {
      // fall through to Gemini
    }
  }

  // 2. Google Gemini Multimodal Audio Transcription
  if (hasGeminiKey()) {
    try {
      const ai = getGeminiClient();
      const model = resolveGeminiModel(settings.aiModel);
      const response = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                inlineData: {
                  mimeType: mimeType.split(';')[0] || 'audio/webm',
                  data: cleanB64,
                },
              },
              {
                text: `Transcribe the spoken voice command accurately into plain text (language hint: ${lang}). Return ONLY the spoken words with proper punctuation. If there is only silence or background noise with no speech, return an empty string.`,
              },
            ],
          },
        ],
      });
      const transcript = String(response.text || '')
        .replace(/^["']|["']$/g, '')
        .trim();

      logActivity({
        category: 'voice',
        action: 'Transcribed speech via Gemini Neural STT',
        tier: 'read_only',
        target: model,
        status: 'completed',
        details: transcript.slice(0, 120),
      });
      return { ok: true, transcript, engine: 'gemini-audio' };
    } catch (err) {
      return { ok: false, error: `Neural transcription failed: ${err.message}` };
    }
  }

  return {
    ok: false,
    error: 'Neural STT requires GEMINI_API_KEY or GROQ_API_KEY in .env (or use Chrome/Edge Browser Live Speech).',
  };
}
