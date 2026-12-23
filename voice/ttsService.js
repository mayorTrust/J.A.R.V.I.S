import { getGeminiTtsClient } from '../ai/geminiClient.js';
import { checkInternetConnectivity } from '../windows/windowsAgent.js';
import { getAllSettings } from '../database/db.js';

const TTS_MODEL = process.env.GEMINI_TTS_MODEL || 'gemini-2.5-flash-preview-tts';

/**
 * Cleans markdown, URLs, code blocks, and HUD glyphs so J.A.R.V.I.S. speaks
 * naturally and clearly without reading punctuation or raw links aloud.
 */
export function sanitizeTextForSpeech(rawText) {
  let text = String(rawText || '');
  // Remove fenced code blocks (replace with brief spoken cue)
  text = text.replace(/```[\s\S]*?```/g, ' Code snippet shown on screen. ');
  // Remove bracketed system tags like [Routed via ...]
  text = text.replace(/\[(?:Routed via|Executed via|Interrupted)[^\]]*\]/gi, '');
  // Convert markdown links [label](url) -> label
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '$1');
  // Replace bare URLs cleanly
  text = text.replace(/https?:\/\/[^\s)]+/gi, '');
  // Strip markdown formatting symbols and HUD bullets
  text = text.replace(/[`*_~#>]+/g, ' ');
  text = text.replace(/[•▸▪▫●◆◇—–|]/g, ', ');
  // Normalize whitespace & punctuation
  text = text.replace(/\s+/g, ' ').replace(/,\s*,+/g, ',').trim();
  return text.slice(0, 1400);
}

/**
 * Wraps raw signed 16-bit little-endian PCM (e.g. Gemini audio/L16;codec=pcm;rate=24000)
 * in a standard 44-byte RIFF/WAVE header so every browser <audio> element plays it cleanly.
 */
export function wrapPcmAsWav(pcmBuffer, { sampleRate = 24000, channels = 1, bitsPerSample = 16 } = {}) {
  const byteRate = (sampleRate * channels * bitsPerSample) / 8;
  const blockAlign = (channels * bitsPerSample) / 8;
  const dataSize = pcmBuffer.length;
  const header = Buffer.alloc(44);

  header.write('RIFF', 0);
  header.writeUInt32LE(36 + dataSize, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM format = 1
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36);
  header.writeUInt32LE(dataSize, 40);

  return Buffer.concat([header, pcmBuffer]);
}

function parseSampleRate(mimeType = '') {
  const m = String(mimeType).match(/rate=(\d+)/i);
  return m ? Number(m[1]) || 24000 : 24000;
}

export async function synthesizeJarvisSpeech(text) {
  const cleanText = sanitizeTextForSpeech(text);
  if (!cleanText) {
    return { fallbackToBrowser: true, reason: 'Empty text' };
  }

  const settings = getAllSettings();
  if (settings.voiceEngine === 'browser') {
    return { fallbackToBrowser: true, reason: 'Browser voice engine selected', spokenText: cleanText };
  }

  const ttsAi = getGeminiTtsClient();
  if (!ttsAi) {
    return { fallbackToBrowser: true, reason: 'API key unavailable', spokenText: cleanText };
  }

  const net = await checkInternetConnectivity();
  if (!net.online) {
    return { fallbackToBrowser: true, reason: 'Offline', spokenText: cleanText };
  }

  const voiceName = settings.ttsVoice || 'Charon';

  try {
    const response = await ttsAi.models.generateContent({
      model: TTS_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Read the following response aloud in a calm, crisp, refined British AI voice like J.A.R.V.I.S. Do not add extra words:\n\n${cleanText}`,
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    });

    const parts = response.candidates?.[0]?.content?.parts || [];
    const inline = parts.find((p) => p.inlineData?.data)?.inlineData;
    const rawBase64 = inline?.data;
    if (!rawBase64) {
      return { fallbackToBrowser: true, reason: 'No audio payload returned', spokenText: cleanText };
    }

    const rawMime = String(inline.mimeType || 'audio/L16;codec=pcm;rate=24000');
    let finalBase64 = rawBase64;
    let finalMime = rawMime;

    // Gemini TTS commonly returns raw L16 PCM — wrap in a real RIFF WAV header for browsers!
    if (/pcm|l16/i.test(rawMime) || !/^audio\/(wav|mpeg|mp3|ogg|webm|mp4)/i.test(rawMime)) {
      const pcmBuf = Buffer.from(rawBase64, 'base64');
      const sampleRate = parseSampleRate(rawMime);
      const wavBuf = wrapPcmAsWav(pcmBuf, { sampleRate, channels: 1, bitsPerSample: 16 });
      finalBase64 = wavBuf.toString('base64');
      finalMime = 'audio/wav';
    }

    return {
      fallbackToBrowser: false,
      mimeType: finalMime,
      audioBase64: finalBase64,
      model: TTS_MODEL,
      voiceName,
      spokenText: cleanText,
    };
  } catch (err) {
    return {
      fallbackToBrowser: true,
      reason: err.message || 'TTS generation failed',
      spokenText: cleanText,
    };
  }
}
