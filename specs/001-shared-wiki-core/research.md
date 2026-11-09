# Research: Shared Wiki Core

**Feature**: `001-shared-wiki-core` | **Date**: 2026-11-08

Each item resolves an open point from the plan's Technical Context. Items marked
**maintainer-owned** describe constraints and scaffolding only; the algorithm itself is written by
the maintainer (Constitution III).

## R1. Wiki source and reuse terms

- **Decision**: Use the Don't Starve Wiki on wiki.gg (`https://dontstarve.wiki.gg`, MediaWiki 1.43,
  `api.php`), main namespace (ns 0) only, and **only pages that apply to Don't Starve Together**
  (rule below). Every stored page and every search result carries its source URL
  (`https://dontstarve.wiki.gg/wiki/<Title>`).
- **DST page selection** (decided by `selectDstPages`, applied to every non-redirect ns 0 page):
  1. A title ending in `/DST` is **kept**. These pages hold the DST version of a topic, for example
     `Deerclops/DST`.
  2. A base page `X` is **shadowed** when `X/DST` exists and that page's `length` is over 500
     bytes. Its content is not fetched. The title `X` is stored as an alias of `X/DST`, so
     `getPage("Deerclops")` returns the DST version. The base page usually describes the
     single-player game, where stats differ (Deerclops has 2,000 health in DS and 4,000 in DST).
  3. Otherwise, if the page contains `{{Exclusivity|…}}`, it is kept only when the list includes
     `Don't Starve Together`. Pages exclusive to Shipwrecked, Hamlet or DS Adventure Mode are
     **excluded**.
  4. Otherwise, the page has no exclusivity marker and is **kept** (for example `Wilson`, or
     general mechanics pages).
- **Measured on 2026-11-08**:
  - 3,280 non-redirect articles in total.
  - 516 kept by the `/DST` suffix, 1,064 by an exclusivity list that includes DST, and 544 with no
    marker. That gives **about 2,124 kept pages**.
  - 642 excluded as other-game only, and 514 shadowed by a `/DST` page.
- **Rationale**: This is the community's active wiki (the v1 repo already moved to it from Fandom).
  The DST set is small enough to sync in full, so v1's "core pages + lazy fetch" split is not
  needed. Excluding other games' pages avoids answers with wrong numbers or with items that DST
  does not have.
- **License**: content is licensed **CC BY-SA 4.0**. Local copying and derived passages are allowed
  with attribution and share-alike. Attribution is met by keeping the source link on every result
  and page. The data file is a local cache and is not redistributed by this project.
- **Alternatives considered**:
  - Fandom DST wiki (outdated since the community moved, and blocked by Cloudflare for
    non-browser clients).
  - Categories (`Don't Starve Together`, `DST-Specific Pages`) plus the `/DST` suffix, as in v1.
    Tagging is incomplete: `Wilson`, `Rope` and `Campfire` carry no DST category.
  - All 3,280 pages, which mixes in DS-only stats and other games' items.
- **Request etiquette**: send a descriptive `User-Agent` (`gaming-companion-v2/<version>`, with no
  personal contact data), use at most 4 requests in parallel, retry 429/5xx/network errors with
  exponential backoff (1 s base, 30 s cap, 8 attempts) and honor `Retry-After`.

## R2. Change detection and fetching

- **Decision**:
  1. Enumerate with `generator=allpages&gapnamespace=0&gaplimit=500&prop=info`. This returns
     `pageid`, `title`, `lastrevid`, `length` and the `redirect` flag for every page in about 10
     requests. Shadowed pages (R1 rule 2) are decided from this listing alone.
  2. Compare `lastrevid` with the stored revision in `pages` or `skipped_pages`. Only new or changed
     pages are fetched. Stored pages missing from the listing are removed, and so are pages that
     have become shadowed.
  3. Fetch content in batches of 50 page IDs with
     `prop=revisions&rvprop=ids|timestamp|content&rvslots=main&formatversion=2`. Then apply R1 rule
     3. Excluded pages are written to `skipped_pages` with their revision, so an unchanged excluded
     page is never fetched again (SC-002). If a kept page later becomes excluded, it is removed from
     `pages`.
  4. Redirects: `prop=redirects` (or `redirects=1` on a lookup) maps a redirect title to its target.
     Redirect titles are stored as aliases of the target page, not as pages.
- **Rationale**: Revision IDs make "unchanged → 0 pages re-processed" exact (SC-002). Batching keeps
  a full first sync to about 50 content requests.
- **Alternatives considered**: `list=recentchanges` (only reaches back about 30 days, so it cannot
  replace a full listing); `action=parse` per page as in v1 (one request per page, and v1 stored
  `Date.now()` as the revision, which breaks change detection).

## R3. Wikitext to passages

- **Decision**: Store raw wikitext, and also derive plain text with a small converter in the core.
  The converter:
  - turns template parameters into `name: value` lines (infobox recipes such as
    `ingredient1 = Log` stay searchable);
  - unwraps links (`[[A|B]]` → `B`) and removes file/category links, tags and formatting;
  - drops decorative templates that add noise to search: `Quotes` (character quotes),
    `Navbutton`, `Navbox` and other navbox templates.

  Passages are produced by splitting on section headings (`==`…`==`), then splitting long sections
  with `RecursiveCharacterTextSplitter` from `@langchain/textsplitters` (about 1,200 characters with
  150 overlap). Every passage keeps the page title and the section path.
- **Rationale**: Most of the useful facts (recipes, stats, drops) are inside templates, and HTML
  rendering would turn them into images. Splitting by section gives the `section` field that
  FR-007 requires.
- **Alternatives considered**: `wtf_wikipedia` (a large dependency tuned for Wikipedia templates);
  fetching rendered HTML (one request per page and noisy markup).
- **Note**: Text conversion and chunking are storage plumbing, not retrieval or ranking, so agents
  may write them.

## R4. Storage engine and driver

- **Decision**: One SQLite file per game, `<dataDir>/dst/wiki.db`, opened with `better-sqlite3`
  (FTS5 is built in), with `sqlite-vec` loaded through `sqliteVec.load(db)`. Search uses an FTS5
  table over passage text and title, and a `vec0` table for embeddings.
- **Rationale**: Required by Constitution II. `better-sqlite3` was proven in v1, its synchronous API
  keeps the code simple, and `sqlite-vec` documents it as a supported host.
- **Alternatives considered**: `node:sqlite` (avoids a native module, but extension loading and its
  stability on Node 22 are less proven, and the overlay app's Electron runtime is a further
  unknown).
- **Consequence for 002**: the Electron app must rebuild `better-sqlite3` for Electron's ABI. v1
  already documents how; 002's plan owns this.

## R5. Embedding model

- **Decision**: Use local Ollama (`http://127.0.0.1:11434`) through `OllamaEmbeddings` from
  `@langchain/ollama`, with the default model `nomic-embed-text` (768 dimensions, about 137M
  parameters). Add the prefixes `search_document: ` and `search_query: `, as the model requires.
  The model name and dimension are stored in `meta`; a mismatch counts as incompatible data and
  needs a new sync.
- **Rationale**: Retrieval must run on the user's machine (II), and the reference machine has no
  GPU. At about 9k passages, a small model embeds the DST set in tens of minutes on CPU, and a
  single query in well under 1 s (fits SC-001). Queries reach the core in English: 003 tells the
  host to translate, and 002's app does the same through its LLM. So a multilingual model is not
  needed yet.
- **Alternatives considered**: `bge-m3` (multilingual but about 4× slower on CPU); `embeddinggemma`
  (a good candidate if `nomic-embed-text` quality is low; switching only means re-syncing);
  Ollama Cloud (would break local-first retrieval).
- **Degraded mode**: if Ollama is unreachable during sync, passages are stored without vectors and
  the run finishes as `completed_with_errors` with `vectors_missing > 0`. The next sync fills in the missing vectors. If it is
  unreachable during search, the maintainer's retriever falls back to keyword search and marks the
  response `degraded: true`.
- **Confirmed (2026-11-08)**: the maintainer runs Ollama 0.40.0 locally for sync and for
  meaning-based search.
  - The reference machine is a Ryzen 5 7520U (4 cores / 8 threads, AVX2) with a Radeon 610M iGPU,
    so Ollama runs on the CPU.
  - Free RAM was about 5.6 GB, and swap was full.
- **CPU limit during sync**: the CPU is shared with other work while sync runs.
  - The Ollama embedder accepts an optional thread count through `GC_EMBED_THREADS`, which is
    passed as `numThread` to `OllamaEmbeddings`. Unset means Ollama's default.
  - Sync sends embeddings in batches of 32 passages, one batch at a time, so only one embedding
    request is in flight.
  - Expected first-sync embedding time is 10–30 minutes. This is an estimate; the real time is
    measured and recorded during this release (see the Assumptions in spec.md).
- **Measured (2026-11-09, reference machine, Ollama 0.40.0 on CPU, `GC_EMBED_THREADS` unset)**:
  - `ollama pull nomic-embed-text` (274 MB): about 1 min 48 s.
  - First sync without the model pulled: 2 min 35 s for 2,123 pages added and 1,157 skipped, in 56
    batches. It stored 22,427 passages, about 2.5 times the 9k assumed above, and `wiki.db` was
    85 MB. Embedding then failed with `model "nomic-embed-text" not found`, because
    `isAvailable()` only checks that Ollama answers on `/api/tags`, not that the model is pulled.
  - Second sync, which only filled the vectors: **95 min 19 s** for 22,427 passages, about 235
    passages per minute (one 32-passage batch every 8 s or so). That is three times the top of the
    estimate. The rate per 10 minutes ranged from 190 to 270 passages per minute. `wiki.db` grew to
    155 MB.
  - Ideas to try, measured against these numbers: check that the model is pulled before fetching
    pages; keep more than one batch in flight (with `OLLAMA_NUM_PARALLEL`) or change the batch size;
    and embed batches while later pages are still being fetched.

## R6. Atomic and resumable sync

- **Decision**: Use a staging copy.
  - On start, if `wiki.db.staging` exists, sync resumes from it. Otherwise it is created from
    `wiki.db` (`VACUUM INTO`), or created empty.
  - All work happens in staging. Each fetched batch is written in one transaction (page row,
    passages, FTS rows and vectors together), so an interruption loses at most one batch and never
    duplicates rows.
  - On success, run an integrity check, then atomically `rename(staging, wiki.db)`.
- **Rationale**: Readers only ever open `wiki.db`, which is always the last complete sync (FR-003).
  Resuming is natural because already-processed pages already carry the new `revision_id`, so
  diffing again skips them (SC-003).
- **Alternatives considered**: generation columns inside one file (every query would need to filter
  by generation, which complicates the maintainer's SQL); WAL with one long transaction (cannot
  resume, and loses all progress on a crash).
- **Readers during rename**: processes that hold `wiki.db` open keep the old file until they reopen
  it. The core reopens when it sees that the file identity (inode or mtime) has changed. That check
  happens on the next call, not in the background.

## R7. Concurrent sync guard

- **Decision**: Create a lock file `<dataDir>/dst/sync.lock` with `open(..., 'wx')`, containing the
  PID and start time. If the lock exists and its PID is alive, the second run exits with code 3 and
  the message "Another sync is running (pid N)". If the PID is dead, the lock is stale; it is
  replaced and a warning is printed.
- **Rationale**: Simple, cross-platform, and no extra dependency.

## R8. Retrieval contract shape (LangChain)

- **Decision**: Use two contracts (FR-006).
  - `WikiRetriever`: an abstract class that extends `BaseRetriever` from `@langchain/core`. It
    returns `Document`s whose `metadata` is a typed `PassageMetadata` (title, section, url, rank,
    pageId, passageId). It also exposes `search(query, { k })` → `SearchResponse` (results plus a
    `degraded` flag), so callers get the flag without reading metadata.
  - `PageReader`: `getPage(title)` → page, `not_found` with suggestions, or an error.

  Implementations are chosen by `createWikiCore({ retriever: "fixture" | "maintainer" })`, so
  callers never import a concrete class (SC-007). The default is `"fixture"` until the maintainer
  retriever works (004 T004 switches it), so 002 and 003 run without extra configuration.
  - Every implementation has a `version` string, recorded in evaluation runs (FR-014; also 002
    FR-016).
  - Limits (`MAX_QUERY_LENGTH`, `MAX_K`, `PAGE_CONTENT_LIMIT`) are exported, so 002 and 003 can
    mirror them in their schemas.
  - `@gaming-companion/core/testing` exports `createFixtureDb()` and `FakeEmbedder`, so 002 and
    003 can test against the real fixture retriever. This is a seam that tests in two packages
    need (Constitution V).
- **Rationale**: Required by Constitution VI. Both 002 (LangChain chains) and 003 (MCP tools) can
  use it directly.
- **Maintainer-owned**: the `"maintainer"` retriever, meaning the BM25 query, vector query, RRF and
  ranking. Scaffolding gives it an open `WikiStore` handle and an `Embedder`, and nothing else.
- **Test implementation**: `FixtureRetriever` drops English stopwords, then returns passages whose
  text contains every remaining query term, in stored order with no scoring. So it does no ranking
  work for the maintainer. Without the stopword step, a natural query like "how to craft boards"
  would match nothing.
- **Close-title suggestions for `not_found`**: these use an FTS5 prefix match on the titles table
  with ordinary `ORDER BY title`, which is lookup plumbing and not ranking. Exact matching is
  case-insensitive and also checks redirect aliases.

## R9. Evaluation

- **Decision**:
  - The questions live in `packages/core/eval/retrieval-questions.json`, with at least 30 questions
    (SC-004), each with `id`, `query`, `expectedPages[]` and an optional `tags[]`.
  - `pnpm eval:retrieval --label <name> [--k 5]` runs them against the real synced DB and saves
    `packages/core/eval/runs/<ISO-time>-<label>.json`. The runs are committed so that before/after
    results ship with ranking changes (Constitution IV).
  - `pnpm eval:compare <runA> <runB>` prints metric deltas and the questions whose rank changed.
  - Metrics are computed at page level: a page's rank is the first rank at which any of its
    passages appears.
    - recall@k = |expected ∩ top-k pages| / |expected|
    - MRR = mean of 1 / (rank of the first expected page), or 0 if no expected page is found
  - A question whose expected page is not in the DB is marked `invalid` and left out of the
    averages (edge case).
- **Rationale**: Page-level scoring matches what callers consume and is independent of chunking.
  Metric functions are pure and tested against hand-calculated values in the default suite, while
  real-model runs stay separate (Constitution VII, FR-015).
- **Alternatives considered**: `openevals` or the LangChain evaluators (allowed only for
  evaluation, but recall and MRR are 20 lines and need no LLM).

## R10. Tooling

- **Decision**:
  - pnpm workspace with `packages/core`.
  - Run TypeScript through `tsx` for the CLIs; test with `vitest`.
  - Node 22 LTS (installed version 22.23.1).
- **Rationale**: Same tooling as v1, and no build step during development.
- **Network-free tests**: vitest setup replaces `globalThis.fetch` with a function that throws, so
  any accidental network call fails the test (SC-006). Wiki responses come from JSON fixtures;
  embeddings come from `FakeEmbeddings` (a deterministic hash into 768 dimensions).
- **Reference machine**: the perf check for SC-001 runs as a separate script
  (`pnpm bench:search`), not in the default suite.
