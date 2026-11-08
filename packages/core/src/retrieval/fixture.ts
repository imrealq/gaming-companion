import { MAX_EXCERPT_LENGTH } from '../limits.js';
import type { Db } from '../store/db.js';
import { validateK, validateQuery, WikiRetriever, type SearchResponse } from './wiki-retriever.js';

const STOPWORDS = new Set([
  'a', 'an', 'the', 'how', 'what', 'where', 'when', 'why', 'who', 'which', 'do', 'does', 'did',
  'i', 'you', 'to', 'in', 'on', 'of', 'for', 'with', 'is', 'are', 'can', 'get',
]);

interface Row {
  passageId: number;
  pageId: number;
  title: string;
  section: string;
  url: string;
  text: string;
}

/** Test implementation (FR-010): substring match on every non-stopword term, in passage_id order,
 *  with no scoring. Result quality is not a goal. */
export class FixtureRetriever extends WikiRetriever {
  readonly version = 'fixture-1';
  private readonly db: () => Db;

  constructor(deps: { db: () => Db }) {
    super();
    this.db = deps.db;
  }

  search(query: string, options: { k?: number } = {}): Promise<SearchResponse> {
    // A throw inside the executor rejects the promise.
    return new Promise(resolve => resolve(this.searchSync(query, options.k)));
  }

  private searchSync(query: string, kOption: number | undefined): SearchResponse {
    const terms = validateQuery(query).toLowerCase().match(/[\p{L}\p{N}]+/gu)?.filter(t => !STOPWORDS.has(t)) ?? [];
    const k = validateK(kOption);
    const db = this.db();
    if (terms.length === 0) return { results: [], degraded: false };

    const rows = db.prepare(`
      SELECT p.passage_id AS passageId, p.page_id AS pageId, g.title, p.section, g.url, p.text
      FROM passages p JOIN pages g ON g.page_id = p.page_id
      WHERE ${terms.map(() => 'instr(lower(p.text), ?) > 0').join(' AND ')}
      ORDER BY p.passage_id
      LIMIT ?
    `).all(...terms, k) as Row[];

    return {
      degraded: false,
      results: rows.map((row, i) => ({
        excerpt: row.text.slice(0, MAX_EXCERPT_LENGTH),
        metadata: {
          rank: i + 1,
          pageId: row.pageId,
          passageId: row.passageId,
          title: row.title,
          section: row.section,
          url: row.url,
        },
      })),
    };
  }
}
