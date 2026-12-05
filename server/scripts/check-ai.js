// Verifies the configured AI provider with one harmless request.
// Never prints the API key; shows only whether it is set, the model, and the reply.
// Usage: npm run ai:check
import { config } from '../src/config/env.js';
import { generate, providerName } from '../src/services/ai/provider.js';

console.log(`Provider: ${config.ai.provider}`);
console.log(`Model:    ${config.ai.geminiModel}`);
console.log(`API key:  ${config.ai.geminiKey ? `set (${config.ai.geminiKey.length} characters)` : 'NOT SET'}`);
if (providerName() === 'none') {
  console.log('\nNo AI provider is active. Add GEMINI_API_KEY to server/.env and run again.');
  process.exit(1);
}
const started = Date.now();
try {
  const reply = await generate({
    system: 'You are a connectivity test. Reply with one short sentence.',
    history: [{ role: 'user', content: 'Say: "Kelela AI connection works."' }],
  });
  console.log(`\nOK in ${Date.now() - started} ms. Reply:\n${reply}`);
} catch (e) {
  console.error(`\nFAILED after ${Date.now() - started} ms: ${e.message}`);
  console.error('Common causes: HTTP 400/403 = invalid or restricted key; 404 = wrong model name; 429 = quota; timeout = network.');
  process.exit(1);
}
