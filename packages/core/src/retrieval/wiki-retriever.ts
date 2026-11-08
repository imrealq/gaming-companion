import { Document } from '@langchain/core/documents';
import { BaseRetriever } from '@langchain/core/retrievers';
import { invalidQuery } from '../errors.js';
import { DEFAULT_K, MAX_K, MAX_QUERY_LENGTH } from '../limits.js';

export interface PassageMetadata {
  rank: number; // 1-based, in result order
  pageId: number;
  passageId: number;
  title: string; // canonical page title
  section: string; // "" for the lead section
  url: string; // source link, carries CC BY-SA attribution
}

export interface SearchResult {
  excerpt: string; // passage text, ≤ 1,200 characters
  metadata: PassageMetadata;
}

export interface SearchResponse {
  results: SearchResult[]; // [] means no results (not an error)
  degraded: boolean; // true when meaning-based search was unavailable
}

/** Trims the query and checks its length; throws `invalid_query`. */
export function validateQuery(query: string): string {
  const trimmed = query.trim();
  if (trimmed.length === 0) throw invalidQuery('The search query is empty.');
  if (trimmed.length > MAX_QUERY_LENGTH) {
    throw invalidQuery(`The search query is longer than ${MAX_QUERY_LENGTH} characters.`);
  }
  return trimmed;
}

/** Defaults `k` to 5 and checks it is an integer from 1 to 50; throws `invalid_query`. */
export function validateK(k: number | undefined): number {
  if (k === undefined) return DEFAULT_K;
  if (!Number.isInteger(k) || k < 1 || k > MAX_K) {
    throw invalidQuery(`k must be an integer from 1 to ${MAX_K}.`);
  }
  return k;
}

export abstract class WikiRetriever extends BaseRetriever<PassageMetadata & { degraded: boolean }> {
  lc_namespace = ['gaming_companion', 'retrievers'];

  /** Identifies the retrieval logic, e.g. "fixture-1" or "maintainer-3". Bumped by the
   *  implementation whenever its results can change. Recorded in evaluation runs. */
  abstract readonly version: string;

  /** Throws WikiCoreError("invalid_query" | "no_data" | "incompatible_data"). */
  abstract search(query: string, options?: { k?: number }): Promise<SearchResponse>;

  async _getRelevantDocuments(query: string): Promise<Document<PassageMetadata & { degraded: boolean }>[]> {
    const { results, degraded } = await this.search(query);
    return results.map(r => new Document({ pageContent: r.excerpt, metadata: { ...r.metadata, degraded } }));
  }
}
