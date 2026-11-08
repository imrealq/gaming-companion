export interface Embedder {
  readonly model: string;
  readonly dimension: number;
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
  /** Resolves false instead of throwing when the backing service is unreachable. */
  isAvailable(): Promise<boolean>;
}
