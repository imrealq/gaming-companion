import { invalidQuery } from '../errors.js';
import { MAX_TITLE_LENGTH, PAGE_CONTENT_LIMIT } from '../limits.js';
import type { Db } from '../store/db.js';
import { findTitle, getPageRow } from '../store/pages.js';

export interface WikiPageView {
  pageId: number;
  title: string;
  url: string;
  content: string; // plain text, at most 20,000 characters
  truncated: boolean;
  revisionTime: string; // ISO-8601
  syncedAt: string; // ISO-8601
  resolvedFrom?: string; // set when the request matched an alias
}

export type GetPageResult
  = | { status: 'found'; page: WikiPageView }
    | { status: 'not_found'; suggestions: string[] }; // ≤ 5 close titles

export interface PageReader {
  /** Throws WikiCoreError("invalid_query" | "no_data" | "incompatible_data"). */
  getPage(title: string): Promise<GetPageResult>;
}

const MAX_SUGGESTIONS = 5;
const MIN_PREFIX = 3;

/** Close titles by FTS5 prefix match on the title column, shortening each word until something
 *  matches. Alphabetical order: this is lookup, not ranking (research R8). */
function suggestTitles(db: Db, title: string): string[] {
  let words: string[] = title.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  const select = db.prepare(`
    SELECT DISTINCT title FROM passages_fts WHERE passages_fts MATCH ? ORDER BY title LIMIT ${MAX_SUGGESTIONS}
  `).pluck();
  while (words.length > 0) {
    const titles = select.all(`title : (${words.map(w => `"${w}"*`).join(' AND ')})`) as string[];
    if (titles.length > 0) return titles;
    if (words.every(w => w.length <= MIN_PREFIX)) break;
    words = words.map(w => (w.length > MIN_PREFIX ? w.slice(0, -1) : w));
  }
  return [];
}

export class SqlitePageReader implements PageReader {
  private readonly db: () => Db;

  constructor(deps: { db: () => Db }) {
    this.db = deps.db;
  }

  getPage(title: string): Promise<GetPageResult> {
    // A throw inside the executor rejects the promise.
    return new Promise(resolve => resolve(this.read(title)));
  }

  private read(title: string): GetPageResult {
    const trimmed = title.trim();
    if (trimmed.length === 0 || trimmed.length > MAX_TITLE_LENGTH) {
      throw invalidQuery(`The page title must be 1 to ${MAX_TITLE_LENGTH} characters.`);
    }
    const db = this.db();
    const match = findTitle(db, trimmed);
    const row = match && getPageRow(db, match.pageId);
    if (!match || !row) return { status: 'not_found', suggestions: suggestTitles(db, trimmed) };

    const truncated = row.contentText.length > PAGE_CONTENT_LIMIT;
    return {
      status: 'found',
      page: {
        pageId: row.pageId,
        title: row.title,
        url: row.url,
        content: truncated ? row.contentText.slice(0, PAGE_CONTENT_LIMIT) : row.contentText,
        truncated,
        revisionTime: row.revisionTime,
        syncedAt: row.syncedAt,
        ...(match.resolvedFrom ? { resolvedFrom: match.resolvedFrom } : {}),
      },
    };
  }
}
