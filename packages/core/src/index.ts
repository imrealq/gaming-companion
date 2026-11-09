// Public API of @gaming-companion/core: exactly what contracts/retrieval.md lists.
export { createWikiCore, type WikiCore, type WikiCoreOptions } from './core.js';
export type { Embedder } from './embed/embedder.js';
export { WikiCoreError, type WikiCoreErrorCode } from './errors.js';
export { MAX_K, MAX_QUERY_LENGTH, PAGE_CONTENT_LIMIT } from './limits.js';
export type { GetPageResult, PageReader, WikiPageView } from './retrieval/page-reader.js';
export type { PictureReader, WikiPicture } from './retrieval/picture-reader.js';
export {
  WikiRetriever,
  type PassageMetadata,
  type SearchResponse,
  type SearchResult,
} from './retrieval/wiki-retriever.js';
