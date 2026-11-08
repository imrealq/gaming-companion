// Research R3: the only module that knows about Ollama Cloud.
import { ChatOllama } from '@langchain/ollama';
import type { KeyCheckResult, ModelProvider } from './provider.js';

export const OLLAMA_CLOUD_URL = 'https://ollama.com';

const CREDIT = /credit|quota|billing/i;

export function createOllamaCloudProvider(apiKey: string, fetchFn: typeof fetch = (...args) => fetch(...args)): ModelProvider {
  const headers = { Authorization: `Bearer ${apiKey}` };
  return {
    chatModel: model => new ChatOllama({ model, baseUrl: OLLAMA_CLOUD_URL, headers }),

    // Research R9: a one-token chat classifies the key; network errors stay separate from key errors.
    async checkKey(model, signal): Promise<KeyCheckResult> {
      let res: Response;
      try {
        res = await fetchFn(`${OLLAMA_CLOUD_URL}/api/chat`, {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, messages: [{ role: 'user', content: 'hi' }], stream: false, options: { num_predict: 1 } }),
          signal,
        });
      }
      catch {
        return 'unreachable';
      }
      if (res.ok) return 'valid';
      if (res.status === 401) return 'invalid';
      if (res.status === 402) return 'no_credit';
      if ((res.status === 403 || res.status === 429) && CREDIT.test(await res.text())) return 'no_credit';
      return 'unreachable';
    },
  };
}
