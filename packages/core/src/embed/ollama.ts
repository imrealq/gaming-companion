import { OllamaEmbeddings } from '@langchain/ollama';
import type { Embedder } from './embedder.js';

export interface OllamaEmbedderOptions {
  baseUrl?: string;
  model?: string;
  dimension?: number;
  /** Defaults to GC_EMBED_THREADS; unset means Ollama's default. */
  numThread?: number;
}

/** Local Ollama embeddings with the nomic-embed-text task prefixes (research R5). */
export class OllamaEmbedder implements Embedder {
  readonly model: string;
  readonly dimension: number;
  private readonly baseUrl: string;
  private readonly inner: OllamaEmbeddings;

  constructor(options: OllamaEmbedderOptions = {}) {
    this.baseUrl = options.baseUrl ?? 'http://127.0.0.1:11434';
    this.model = options.model ?? 'nomic-embed-text';
    this.dimension = options.dimension ?? 768;
    const envThreads = Number(process.env.GC_EMBED_THREADS);
    const numThread = options.numThread ?? (envThreads > 0 ? envThreads : undefined);
    this.inner = new OllamaEmbeddings({
      baseUrl: this.baseUrl,
      model: this.model,
      ...(numThread ? { requestOptions: { numThread } } : {}),
    });
  }

  embedDocuments(texts: string[]): Promise<number[][]> {
    return this.inner.embedDocuments(texts.map(t => `search_document: ${t}`));
  }

  embedQuery(text: string): Promise<number[]> {
    return this.inner.embedQuery(`search_query: ${text}`);
  }

  /** True when Ollama answers and the model is pulled. */
  async isAvailable(): Promise<boolean> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tags`, { signal: AbortSignal.timeout(1000) });
      if (!response.ok) return false;
      const body = await response.json() as { models?: { name: string }[] };
      return (body.models ?? []).some(m => m.name === this.model || m.name === `${this.model}:latest`);
    }
    catch {
      return false;
    }
  }
}
