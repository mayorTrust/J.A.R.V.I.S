import { GoogleGenAI } from '@google/genai';

let sharedClient = null;
let sharedTtsClient = null;

export function hasGeminiKey() {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.trim().length > 10);
}

export function getGeminiClient() {
  if (!hasGeminiKey()) {
    return null;
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedClient;
}

export function getGeminiTtsClient() {
  if (!hasGeminiKey()) {
    return null;
  }
  if (!sharedTtsClient) {
    sharedTtsClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return sharedTtsClient;
}
