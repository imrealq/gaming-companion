// Spike S2 (research R3): real Ollama Cloud calls, never part of `pnpm test`.
// Usage: OLLAMA_API_KEY=... pnpm --filter @gaming-companion/companion spike:tools [model ...]
import { ChatOllama } from '@langchain/ollama';
import { HumanMessage, SystemMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { EMIT_CARD_PARAMS, parseCard } from '../src/answer/card-schema.js';
import { loadPrompt } from '../src/answer/prompt.js';

// The real system prompt: without it the models never see the nested card fields (research R3).
const PROMPT = loadPrompt('prompts/system.v1.txt').text;

const BASE_URL = 'https://ollama.com';
const TRIES = 10;
const QUESTION = 'How do I craft a Spear in Don\'t Starve Together? Answer by calling emit_card once. '
  + 'Facts: Spear needs 1 Rope, 1 Flint and 2 Twigs at a Science Machine. Rope needs 3 Cut Grass.';

const key = process.env.OLLAMA_API_KEY;
if (!key) {
  console.error('Set OLLAMA_API_KEY first.');
  process.exit(2);
}

const emitCard = tool(() => 'ok', {
  name: 'emit_card',
  description: 'Emit the final answer as one structured card.',
  schema: EMIT_CARD_PARAMS,
});

function chat(model: string, apiKey: string): ChatOllama {
  return new ChatOllama({ model, baseUrl: BASE_URL, headers: { Authorization: `Bearer ${apiKey}` } });
}

const models = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ['gemma4:31b', 'gpt-oss:120b'];
for (const model of models) {
  let parsedCalls = 0;
  let validCards = 0;
  for (let i = 0; i < TRIES; i++) {
    try {
      const reply = await chat(model, key).bindTools([emitCard]).invoke([new SystemMessage(PROMPT), new HumanMessage(QUESTION)]);
      const call = reply.tool_calls?.find(c => c.name === 'emit_card');
      if (call) {
        parsedCalls++;
        if (parseCard((call.args as { card?: unknown }).card).ok) validCards++;
      }
    }
    catch (err) {
      console.error(`${model} try ${i + 1}: ${(err as Error).message}`);
    }
  }
  console.log(`${model}: parsed tool_calls ${parsedCalls}/${TRIES}, schema-valid cards ${validCards}/${TRIES}`);
}

const res = await fetch(`${BASE_URL}/api/chat`, {
  method: 'POST',
  headers: { 'Authorization': 'Bearer invalid', 'Content-Type': 'application/json' },
  body: JSON.stringify({ model: models[0], messages: [{ role: 'user', content: 'hi' }], stream: false }),
});
console.log(`invalid key: HTTP ${res.status}`);

const tags = await fetch(`${BASE_URL}/api/tags`, { headers: { Authorization: `Bearer ${key}` } });
const names = ((await tags.json()) as { models?: { name: string }[] }).models?.map(m => m.name) ?? [];
for (const model of models) console.log(`${model} listed on Ollama Cloud: ${names.includes(model)}`);
