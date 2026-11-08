// Research R3: the only module that knows about Ollama Cloud.
import { ChatOllama } from '@langchain/ollama';
import type { ModelProvider } from './provider.js';

export const OLLAMA_CLOUD_URL = 'https://ollama.com';

export function createOllamaCloudProvider(apiKey: string): ModelProvider {
  return {
    chatModel: model => new ChatOllama({ model, baseUrl: OLLAMA_CLOUD_URL, headers: { Authorization: `Bearer ${apiKey}` } }),
    checkKey: () => Promise.reject(new Error('not implemented')),
  };
}
