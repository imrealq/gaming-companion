import { afterEach, describe, expect, it, vi } from 'vitest';
import { OllamaEmbedder } from '../../src/embed/ollama.js';

function tags(names: string[], ok = true) {
  return () => Promise.resolve(new Response(JSON.stringify({ models: names.map(name => ({ name })) }), { status: ok ? 200 : 500 }));
}

describe('OllamaEmbedder.isAvailable', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is true when the model is pulled', async () => {
    vi.stubGlobal('fetch', tags(['llama3:latest', 'nomic-embed-text:latest']));
    expect(await new OllamaEmbedder().isAvailable()).toBe(true);
  });

  it('is false when Ollama answers but the model is not pulled', async () => {
    vi.stubGlobal('fetch', tags(['llama3:latest']));
    expect(await new OllamaEmbedder().isAvailable()).toBe(false);
  });

  it('is false when Ollama returns an error', async () => {
    vi.stubGlobal('fetch', tags(['nomic-embed-text:latest'], false));
    expect(await new OllamaEmbedder().isAvailable()).toBe(false);
  });

  it('is false when Ollama is not running', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('fetch failed')));
    expect(await new OllamaEmbedder().isAvailable()).toBe(false);
  });
});
