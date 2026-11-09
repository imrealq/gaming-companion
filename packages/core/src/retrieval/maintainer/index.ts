/**
 * [MAINTAINER] Maintainer-owned retrieval (Constitution III, specs/004-hybrid-retrieval/tasks.md: T001–T004).
 *
 * BM25 over `passages_fts`, KNN over `passage_vectors`, RRF fusion and final ranking are written
 * by the maintainer, not by agents. Until then this stub throws `not implemented`, and the
 * `maintainer` contract tests are skipped.
 *
 * - `db()` returns the open, checked `wiki.db`; call it once per search (it reopens after a new
 *   sync and throws `no_data` / `incompatible_data`).
 * - `validateQuery` / `validateK` from `../wiki-retriever.js` implement the C3 limits.
 * - When `embedder.isAvailable()` is false, return keyword results with `degraded: true` (C9).
 */
import type { Embedder } from '../../embed/embedder.js';
import type { Db } from '../../store/db.js';
import { WikiRetriever, type SearchResponse } from '../wiki-retriever.js';

export class MaintainerRetriever extends WikiRetriever {
  readonly version = 'maintainer-0';
  protected readonly db: () => Db;
  protected readonly embedder: Embedder;

  constructor(deps: { db: () => Db; embedder: Embedder }) {
    super();
    this.db = deps.db;
    this.embedder = deps.embedder;
  }

  search(): Promise<SearchResponse> {
    return Promise.reject(new Error('not implemented'));
  }
}
