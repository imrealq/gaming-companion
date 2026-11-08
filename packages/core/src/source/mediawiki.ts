import { SOURCE_BASE_URL } from '../store/db.js';
import { pageUrl } from './url.js';
import { WikiSourceError, type FetchedPage, type ListedPage, type WikiSource } from './wiki-source.js';

export const USER_AGENT = 'gaming-companion-v2/0.1.0';
const BATCH_SIZE = 50;

export interface MediaWikiSourceOptions {
  apiUrl?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

interface ApiPage {
  pageid?: number;
  title: string;
  missing?: boolean;
  lastrevid?: number;
  length?: number;
  redirect?: boolean;
  redirects?: { pageid: number; title: string }[];
  revisions?: { revid: number; timestamp: string; slots: { main: { content: string } } }[];
}

interface ApiResponse {
  continue?: Record<string, string>;
  error?: { code: string; info: string };
  query?: { pages?: ApiPage[] };
}

/** Client for the wiki.gg MediaWiki API (research R1, R2): at most 4 requests in flight, retries
 *  429/5xx/network errors with exponential backoff (1 s base, 30 s cap, 8 attempts). */
export class MediaWikiSource implements WikiSource {
  private readonly apiUrl: string;
  private readonly fetchFn: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private inFlight = 0;
  private readonly waiting: (() => void)[] = [];

  constructor(options: MediaWikiSourceOptions = {}) {
    this.apiUrl = options.apiUrl ?? `${SOURCE_BASE_URL}/api.php`;
    this.fetchFn = options.fetch ?? fetch;
    this.sleep = options.sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
  }

  async listPages(): Promise<ListedPage[]> {
    const pages = new Map<number, ApiPage>();
    const redirectTargets = new Map<number, string>();
    let next: Record<string, string> | undefined = {};
    while (next) {
      const response = await this.request({
        generator: 'allpages', gapnamespace: '0', gaplimit: '500',
        prop: 'info|redirects', rdlimit: 'max', rdnamespace: '0', rdprop: 'pageid|title',
        ...next,
      });
      for (const page of response.query?.pages ?? []) {
        if (page.pageid === undefined) continue;
        pages.set(page.pageid, { ...pages.get(page.pageid), ...page });
        for (const r of page.redirects ?? []) redirectTargets.set(r.pageid, page.title);
      }
      next = response.continue;
    }
    return [...pages.values()].map((p) => {
      const target = redirectTargets.get(p.pageid!);
      return {
        pageId: p.pageid!,
        title: p.title,
        lastRevId: p.lastrevid ?? 0,
        length: p.length ?? 0,
        isRedirect: p.redirect === true,
        ...(p.redirect && target ? { redirectTarget: target } : {}),
      };
    });
  }

  async fetchPages(pageIds: number[]): Promise<FetchedPage[]> {
    const batches: number[][] = [];
    for (let i = 0; i < pageIds.length; i += BATCH_SIZE) batches.push(pageIds.slice(i, i + BATCH_SIZE));
    const results = await Promise.all(batches.map(batch => this.request({
      prop: 'revisions', rvprop: 'ids|timestamp|content', rvslots: 'main', pageids: batch.join('|'),
    })));
    return results.flatMap(response => (response.query?.pages ?? []).flatMap((page) => {
      const revision = page.revisions?.[0];
      if (page.missing || page.pageid === undefined || !revision) return [];
      return [{
        pageId: page.pageid,
        title: page.title,
        revisionId: revision.revid,
        revisionTime: revision.timestamp,
        wikitext: revision.slots.main.content,
        url: pageUrl(page.title),
      }];
    }));
  }

  private async request(params: Record<string, string>): Promise<ApiResponse> {
    const url = new URL(this.apiUrl);
    for (const [key, value] of Object.entries({ action: 'query', format: 'json', formatversion: '2', ...params })) {
      url.searchParams.set(key, value);
    }
    await this.acquire();
    try {
      return await this.withRetry(url);
    }
    finally {
      this.release();
    }
  }

  private async withRetry(url: URL): Promise<ApiResponse> {
    const attempts = 8;
    let lastError = '';
    for (let attempt = 1; attempt <= attempts; attempt++) {
      let retryAfterMs: number | undefined;
      try {
        const response = await this.fetchFn(url, { headers: { 'User-Agent': USER_AGENT } });
        if (response.ok) {
          const body = await response.json() as ApiResponse;
          if (body.error) throw new WikiSourceError(`API error ${body.error.code}: ${body.error.info}`);
          return body;
        }
        if (response.status !== 429 && response.status < 500) throw new WikiSourceError(`HTTP ${response.status}`);
        lastError = `HTTP ${response.status}`;
        const retryAfter = Number(response.headers.get('retry-after'));
        if (retryAfter > 0) retryAfterMs = retryAfter * 1000;
      }
      catch (error) {
        if (error instanceof WikiSourceError) throw error;
        lastError = error instanceof Error ? error.message : String(error);
      }
      if (attempt < attempts) await this.sleep(retryAfterMs ?? Math.min(30_000, 1000 * 2 ** (attempt - 1)));
    }
    throw new WikiSourceError(`${lastError} after ${attempts} attempts`);
  }

  private async acquire(): Promise<void> {
    if (this.inFlight < 4) {
      this.inFlight++;
      return;
    }
    await new Promise<void>(resolve => this.waiting.push(resolve)); // the releaser hands over its slot
  }

  private release(): void {
    const next = this.waiting.shift();
    if (next) next();
    else this.inFlight--;
  }
}
