export interface ListedPage {
  pageId: number;
  title: string;
  lastRevId: number;
  length: number; // bytes
  isRedirect: boolean;
  redirectTarget?: string; // set for redirects whose target is in the main namespace
}

export interface FetchedPage {
  pageId: number;
  title: string;
  revisionId: number;
  revisionTime: string; // ISO-8601
  wikitext: string;
  url: string;
}

export interface WikiSource {
  listPages(): Promise<ListedPage[]>;
  /** Pages missing upstream are left out of the result. Throws WikiSourceError on HTTP or
   *  network failure. */
  fetchPages(pageIds: number[]): Promise<FetchedPage[]>;
}

/** A request failure after retries. Sync records it per page instead of stopping. */
export class WikiSourceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WikiSourceError';
  }
}
