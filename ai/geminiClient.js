import { GoogleGenAI } from '@google/genai';

let sharedClient = null;
let sharedTtsClient = null;

export const DEFAULT_GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
export const GEMINI_FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro'];

export function resolveGeminiModel(preferred = '') {
  const clean = String(preferred || '').trim();
  return clean || DEFAULT_GEMINI_MODEL;
}

export function hasGeminiKey() {
  const key = process.env.GEMINI_API_KEY;
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.trim().length > 10);
}

export function hasGroqKey() {
  const key = process.env.GROQ_API_KEY;
  return Boolean(key && key.trim().length > 10);
}

export function hasOpenAIKey() {
  const key = process.env.OPENAI_API_KEY;
  return Boolean(key && key.trim().length > 10);
}

export function getActiveAiProvider() {
  if (hasGeminiKey()) return { provider: 'gemini', model: DEFAULT_GEMINI_MODEL };
  if (hasGroqKey()) return { provider: 'groq', model: process.env.GROQ_MODEL || 'llama-3.3-70b-versatile' };
  if (hasOpenAIKey()) return { provider: 'openai', model: process.env.OPENAI_MODEL || 'gpt-4o-mini' };
  if (process.env.LOCAL_LLM_URL) return { provider: 'ollama', model: process.env.LOCAL_LLM_MODEL || 'llama3.2' };
  return { provider: 'local-cognitive', model: 'jarvis-local-cortex' };
}

export function getGeminiClient() {
  if (!hasGeminiKey()) {
    return null;
  }
  if (!sharedClient) {
    sharedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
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
    });
  }
  return sharedTtsClient;
}
