# Contract: Retrieval and Page Reading (TypeScript API)

**Package**: `@gaming-companion/core` | **Consumers**: 002 companion overlay, 003 local wiki MCP

This is the only surface that downstream features import. Everything else in `packages/core` is
internal. Contract tests in `packages/core/tests/contract/` run the same suite against every
implementation (SC-007).

```ts
import { BaseRetriever } from "@langchain/core/retrievers";
import type { Document } from "@langchain/core/documents";

// ---- Factory: the only way callers obtain implementations ----
export interface WikiCoreOptions {
  game?: "dst";                         // default "dst"
  dataDir?: string;                     // default: see data-model.md; env GC_DATA_DIR
  retriever?: "fixture" | "maintainer"; // default from env GC_RETRIEVER, else "maintainer"
  embedder?: Embedder;                  // default: Ollama (research R5); tests pass a fake
}
export function createWikiCore(options?: WikiCoreOptions): WikiCore;

export interface WikiCore {
  retriever: WikiRetriever;
  pages: PageReader;
  close(): void;
}

// ---- Search contract (FR-006, FR-007) ----
export interface PassageMetadata {
  rank: number;          // 1-based, in result order
  pageId: number;
  passageId: number;
  title: string;         // canonical page title
  section: string;       // "" for the lead section
  url: string;           // source link, carries CC BY-SA attribution
}

export interface SearchResult {
  excerpt: string;       // passage text, ≤ 1,200 characters
  metadata: PassageMetadata;
}

export interface SearchResponse {
  results: SearchResult[];  // [] means no results (not an error)
  degraded: boolean;        // true when meaning-based search was unavailable
}

export abstract class WikiRetriever extends BaseRetriever {
  /** Throws WikiCoreError("invalid_query" | "no_data" | "incompatible_data"). */
  abstract search(query: string, options?: { k?: number }): Promise<SearchResponse>;
  // _getRelevantDocuments(query) is implemented once in the base class by calling search():
  // Document.pageContent = excerpt, Document.metadata = PassageMetadata & { degraded }.
}

// ---- Page contract (FR-006) ----
export interface WikiPageView {
  pageId: number;
  title: string;
  url: string;
  content: string;          // plain text, at most 20,000 characters
  truncated: boolean;
  revisionTime: string;     // ISO-8601
  syncedAt: string;         // ISO-8601
  resolvedFrom?: string;    // set when the request matched a redirect alias
}

export type GetPageResult =
  | { status: "found"; page: WikiPageView }
  | { status: "not_found"; suggestions: string[] };  // ≤ 5 close titles

export interface PageReader {
  /** Throws WikiCoreError("invalid_query" | "no_data" | "incompatible_data"). */
  getPage(title: string): Promise<GetPageResult>;
}

// ---- Errors ----
export type WikiCoreErrorCode = "invalid_query" | "no_data" | "incompatible_data";
export class WikiCoreError extends Error {
  readonly code: WikiCoreErrorCode;
  // message is user-facing, e.g. "No wiki data found. Run `pnpm sync` first."
}

// ---- Embedding seam (used by sync and by retrievers) ----
export interface Embedder {
  readonly model: string;
  readonly dimension: number;
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
  /** Resolves false instead of throwing when the backing service is unreachable. */
  isAvailable(): Promise<boolean>;
}
```

## Behavioral guarantees (tested by the contract suite)

| # | Given | When | Then |
|---|-------|------|------|
| C1 | fixture DB | `search("boards")` | each result has every `PassageMetadata` field; ranks are 1…n with no gaps |
| C2 | fixture DB | `search(q, { k: 3 })` | `results.length ≤ 3` |
| C3 | any DB | `search("   ")`, a 501-character query, or `k` of 0 or 51 | throws `invalid_query` |
| C4 | no DB / unfinished sync | any call | throws `no_data`; the message contains `pnpm sync` |
| C5 | wrong `schema_version` or embedding model | any call | throws `incompatible_data` |
| C6 | fixture DB | `getPage("science machine")`, in any letter case | `found`, with the canonical title "Science Machine" |
| C7 | fixture DB with aliases | `getPage("Board")` (redirect) or `getPage("Deerclops")` (base of `Deerclops/DST`) | `found` with the target page (`Boards`, `Deerclops/DST`) and `resolvedFrom` set |
| C8 | fixture DB | `getPage("Boardz")` | `not_found`; `suggestions` contains "Boards" |
| C9 | embedder unavailable | `search(q)` | still returns keyword results and `degraded: true` (maintainer impl only; the fixture impl always returns `false`) |
| C10 | any impl | `retriever.invoke(q)` | returns the same passages as `search(q)` as `Document[]` |
| C11 | networking disabled | the whole suite | passes (SC-006) |

## Implementations

| name | owner | notes |
|------|-------|-------|
| `fixture` | agent | Returns passages that contain every query term, in stored order, with no scoring. It exists so that 002 and 003 can start work (FR-010). |
| `maintainer` | **maintainer** | BM25 over `passages_fts`, KNN over `passage_vectors`, RRF fusion and final ranking (FR-008, FR-009). Scaffolding provides `packages/core/src/retrieval/maintainer/index.ts`; until it is written, this stub throws `not implemented` and the contract tests for it are skipped. |
