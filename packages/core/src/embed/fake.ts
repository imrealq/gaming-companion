import type { Embedder } from './embedder.js';

const DIMENSION = 768;

/** Deterministic: hashes each lowercase token into one of 768 slots, then L2-normalizes. */
export function hashEmbed(text: string, dimension = DIMENSION): number[] {
  const vector = new Array<number>(dimension).fill(0);
  for (const token of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    let hash = 0x811c9dc5; // FNV-1a
    for (let i = 0; i < token.length; i++) {
      hash ^= token.charCodeAt(i);
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    vector[hash % dimension]! += hash & 0x80000000 ? -1 : 1;
  }
  const norm = Math.hypot(...vector);
  return norm === 0 ? vector : vector.map(v => v / norm);
}

export class FakeEmbedder implements Embedder {
  readonly model: string = 'fake-hash';
  readonly dimension = DIMENSION;
  private readonly available: boolean;

  constructor(options: { available?: boolean } = {}) {
    this.available = options.available ?? true;
  }

  embedDocuments(texts: string[]): Promise<number[][]> {
    if (!this.available) return Promise.reject(new Error('fake embedder unavailable'));
    return Promise.resolve(texts.map(t => hashEmbed(t)));
  }

  embedQuery(text: string): Promise<number[]> {
    if (!this.available) return Promise.reject(new Error('fake embedder unavailable'));
    return Promise.resolve(hashEmbed(text));
  }

  isAvailable(): Promise<boolean> {
    return Promise.resolve(this.available);
  }
}
