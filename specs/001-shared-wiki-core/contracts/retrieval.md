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
  retriever?: "fixture" | "maintainer"; // default from env GC_RETRIEVER, else "fixture"
                                        // (004 T004 switches the default to "maintainer")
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
  /** Identifies the retrieval logic, e.g. "fixture-1" or "maintainer-3". Bumped by the
   *  implementation whenever its results can change. Recorded in evaluation runs. */
  abstract readonly version: string;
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

// ---- Limits (exported so callers can mirror them in their own schemas) ----
export const MAX_QUERY_LENGTH = 500;      // after trim
export const MAX_K = 50;
export const PAGE_CONTENT_LIMIT = 20_000; // characters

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
| C5 | wrong `schema_version` or embedding model, or a damaged file (random bytes) | any call | throws `incompatible_data` |
| C6 | fixture DB | `getPage("science machine")`, in any letter case | `found`, with the canonical title "Science Machine" |
| C7 | fixture DB with aliases | `getPage("Board")` (redirect) or `getPage("Deerclops")` (base of `Deerclops/DST`) | `found` with the target page (`Boards`, `Deerclops/DST`) and `resolvedFrom` set |
| C8 | fixture DB | `getPage("Boardz")` | `not_found`; `suggestions` contains "Boards" |
| C9 | embedder unavailable | `search(q)` | still returns keyword results and `degraded: true` (maintainer impl only; the fixture impl always returns `false`) |
| C10 | any impl | `retriever.invoke(q)` | returns the same passages as `search(q)` as `Document[]` |
| C11 | networking disabled | the whole suite | passes (SC-006) |
| C12 | any impl | read `retriever.version` | a non-empty string, the same across calls |

## Implementations

| name | owner | notes |
|------|-------|-------|
| `fixture` | agent | This is the spec's "test implementation" (FR-010), and the default until 004 T004. It lowercases the query, drops a fixed English stopword list (`a`, `an`, `the`, `how`, `what`, `where`, `when`, `why`, `who`, `which`, `do`, `does`, `did`, `i`, `you`, `to`, `in`, `on`, `of`, `for`, `with`, `is`, `are`, `can`, `get`), and returns passages whose text contains every remaining term as a substring, in `passage_id` order, with no scoring. `version` is `"fixture-1"`. It exists so that 002 and 003 can start work; result quality is not a goal. |
| `maintainer` | **maintainer** | BM25 over `passages_fts`, KNN over `passage_vectors`, RRF fusion and final ranking (FR-009; 004 FR-001). Scaffolding provides `packages/core/src/retrieval/maintainer/index.ts`; until it is written, this stub throws `not implemented` and the contract tests for it are skipped. The maintainer sets and bumps its `version`. |

## Pictures (006)

`WikiCore.pictures` returns the stored infobox picture of a page by exact title or alias. The
interface, the `PictureSource` seam and the sync summary fields are in
[006 contracts/core-pictures.md](../../006-entity-images/contracts/core-pictures.md).

## Test support: `@gaming-companion/core/testing`

A second, small entry point for other packages' tests (002, 003). It is not used at runtime.

```ts
export function createFixtureDb(): { dataDir: string; cleanup(): void };
export class FakeEmbedder implements Embedder { constructor(options?: { available?: boolean }) }
```

- `createFixtureDb()` writes a complete `wiki.db` into a new temp `dataDir`, built from the
  bundled fixture wiki: about 8 DST pages, including `Boards`, `Deerclops/DST` and `Science
  Machine`, with a `redirect` alias (`Board`) and a `dst_variant` alias (`Deerclops`).
- Typical use: `createWikiCore({ dataDir, retriever: "fixture", embedder: new FakeEmbedder() })`.
