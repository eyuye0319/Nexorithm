// Configurable LLM provider layer. Add providers by implementing generate({ system, history }).
import { config } from '../../config/env.js';

export class ProviderError extends Error {}

async function geminiGenerate({ system, history }) {
  if (!config.ai.geminiKey) throw new ProviderError('GEMINI_API_KEY not configured');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), config.ai.timeoutMs);
  try {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(config.ai.geminiModel)}:generateContent`;
    const r = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.ai.geminiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: history.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 4096,
          ...(config.ai.geminiThinkingLevel && /^gemini-[3-9]/.test(config.ai.geminiModel) ? { thinkingConfig: { thinkingLevel: config.ai.geminiThinkingLevel } } : {}),
        },
        // GBV support conversations necessarily discuss abuse; keep only high-severity blocking.
        safetySettings: ['HARM_CATEGORY_HARASSMENT', 'HARM_CATEGORY_HATE_SPEECH', 'HARM_CATEGORY_SEXUALLY_EXPLICIT', 'HARM_CATEGORY_DANGEROUS_CONTENT']
          .map((category) => ({ category, threshold: 'BLOCK_ONLY_HIGH' })),
      }),
    });
    if (!r.ok) throw new ProviderError(`Gemini HTTP ${r.status}`);
    const data = await r.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
    if (!text) throw new ProviderError(`Gemini returned no text (${data?.candidates?.[0]?.finishReason ?? data?.promptFeedback?.blockReason ?? 'unknown'})`);
    return text;
  } catch (e) {
    if (e.name === 'AbortError') throw new ProviderError('AI provider timeout');
    throw e instanceof ProviderError ? e : new ProviderError(e.message);
  } finally {
    clearTimeout(timer);
  }
}

// Test hook: lets automated tests substitute a fake provider (never used in production).
let override = null;
export function __setProviderForTests(fn) { override = fn; }

export function providerName() {
  if (override) return 'test';
  return config.ai.provider === 'gemini' && config.ai.geminiKey ? `gemini:${config.ai.geminiModel}` : 'none';
}

export async function generate(args) {
  if (override) return override(args);
  if (config.ai.provider === 'gemini') return geminiGenerate(args);
  throw new ProviderError('No AI provider configured');
}
