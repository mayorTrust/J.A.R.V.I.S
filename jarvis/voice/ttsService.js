import { getGeminiTtsClient, hasGeminiKey } from '../ai/geminiClient.js';
import { checkInternetConnectivity } from '../windows/windowsAgent.js';
import { getAllSettings } from '../database/db.js';

export async function synthesizeJarvisSpeech(text) {
  const cleanText = String(text || '').trim().slice(0, 1200);
  if (!cleanText) {
    return { fallbackToBrowser: true, reason: 'Empty text' };
  }

  const settings = getAllSettings();
  if (settings.voiceEngine === 'browser') {
    return { fallbackToBrowser: true, reason: 'Browser voice engine selected' };
  }

  const ttsAi = getGeminiTtsClient();
  if (!ttsAi) {
    return { fallbackToBrowser: true, reason: 'API key unavailable' };
  }

  const net = await checkInternetConnectivity();
  if (!net.online) {
    return { fallbackToBrowser: true, reason: 'Offline' };
  }

  try {
    const response = await ttsAi.models.generateContent({
      model: 'gemini-3.8-flash-lite-tts',
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: cleanText,
              speechMetadata: {
                style: 'Sophisticated British AI butler, calm, articulate, warm, refined British Received Pronunciation',
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Charon' },
          },
        },
      },
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      return { fallbackToBrowser: true, reason: 'No audio payload returned' };
    }

    return {
      fallbackToBrowser: false,
      mimeType: 'audio/wav',
      audioBase64: base64Audio,
      model: 'gemini-3.8-flash-lite-tts',
    };
  } catch (err) {
    return {
      fallbackToBrowser: true,
      reason: err.message || 'TTS generation failed',
    };
  }
}
