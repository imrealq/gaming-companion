---

description: "Task list for Shared Wiki Core"
---

# Tasks: Shared Wiki Core

**Input**: Design documents from `specs/001-shared-wiki-core/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/retrieval.md, contracts/cli.md, quickstart.md

**Tests**: The spec requires tests. Each user story has an Independent Test, and FR-015 and
SC-006 require an offline default suite. The contract suite (C1–C12) is defined in
contracts/retrieval.md. Within each story, write the tests first and confirm that they fail.

**Organization**: Tasks are grouped by user story. Tasks marked **[MAINTAINER]** are written by the
maintainer, not by an agent (Constitution III). Agents MUST NOT implement them.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: US1 (sync), US2 (retrieval contract), US3 (evaluation)
- All paths are relative to the repo root (the worktree `.worktree/feat/shared-wiki-core`).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Turn the repo into a pnpm workspace with `packages/core`.

- [X] T001 Create `pnpm-workspace.yaml` with `packages: ["packages/*", "apps/*"]` (002 and 003 add apps later, so they do not touch this file), and create `packages/core/package.json`:
  - name `@gaming-companion/core`, `"type": "module"`, `"private": true`
  - `"exports": { ".": "./src/index.ts", "./testing": "./src/testing/index.ts" }`
  - `"scripts": { "test": "vitest run" }`
- [X] T002 Add dependencies to `packages/core/package.json` with `pnpm --filter @gaming-companion/core add`, then commit the updated `pnpm-lock.yaml`:
  - runtime: `better-sqlite3`, `sqlite-vec`, `@langchain/core`, `@langchain/textsplitters`, `@langchain/ollama`
  - dev: `@types/better-sqlite3`, `vitest`, `tsx`
- [X] T003 Add root `package.json` scripts, keeping the existing scripts unchanged:
  - `test`: `pnpm -r --if-present test` (runs every workspace package, so 002 and 003 do not change this line)
  - `sync`: `tsx packages/core/src/cli/sync.ts`
  - `eval:retrieval`: `tsx packages/core/src/cli/eval-retrieval.ts`
  - `eval:compare`: `tsx packages/core/src/cli/eval-compare.ts`
  - `bench:search`: `tsx packages/core/src/cli/bench-search.ts`
- [X] T004 [P] Create `packages/core/vitest.config.ts` with `setupFiles: ["tests/setup.ts"]`. Create `packages/core/tests/setup.ts`, which replaces `globalThis.fetch` with a function that throws `"network disabled in tests"` (SC-006).
- [X] T005 [P] Check that `pnpm lint` and `pnpm typecheck` pass with the new files. Adjust root `tsconfig.json` `include`/`exclude` only if `packages/core` is not picked up.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Errors, DB schema, store helpers and the embedding seam that every story uses.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T006 [P] Create `WikiCoreError` in `packages/core/src/errors.ts`:
  - `code: "invalid_query" | "no_data" | "incompatible_data"`
  - helpers `noData()` (message: "No wiki data found. Run `pnpm sync` first.") and `incompatibleData(reason)` (message ends: "Run `pnpm sync --rebuild`.")
- [X] T007 [P] Implement data dir resolution in `packages/core/src/paths.ts`:
  - `GC_DATA_DIR`, else `$XDG_DATA_HOME/gaming-companion`, else `~/.local/share/gaming-companion`; on Windows `%LOCALAPPDATA%\gaming-companion`
  - `dbPath(dataDir, "dst")` → `<dataDir>/dst/wiki.db`; `stagingPath` → `wiki.db.staging`; `lockPath` → `sync.lock`
- [X] T008 Implement `openDb(path, { readonly })` in `packages/core/src/store/db.ts`:
  - opens `better-sqlite3` and loads `sqlite-vec` via `sqliteVec.load(db)`
  - `createSchema(db, { embeddingModel, embeddingDim })` creates schema v1 exactly as in data-model.md: `meta`, `pages`, `aliases`, `passages`, `passages_fts` (`fts5(title, section, text, tokenize='porter unicode61')` with `rowid = passage_id`), `passage_vectors` (`vec0(passage_id INTEGER PRIMARY KEY, embedding float[768])`), `skipped_pages` (`reason`: `other_game` | `shadowed`), `sync_runs` (with `pages_skipped`), `sync_failures`; `aliases.kind` is `redirect` | `dst_variant`
  - enables `foreign_keys = ON`, with ON DELETE CASCADE from `pages`
- [X] T009 Implement `assertReadable(db, expected)` in `packages/core/src/store/db.ts`. It throws:
  - `no_data` when the file is missing or `last_completed_sync_id` is absent;
  - `incompatible_data` when `schema_version`, `embedding_model` or `embedding_dim` differ, or when the DB cannot be opened.
- [X] T010 Implement store helpers in `packages/core/src/store/pages.ts` (reads and writes only, no search queries):
  - `upsertPage` writes the page row, its passages, FTS rows and optional vectors, all in one transaction. It replaces the page's old passages, FTS rows and vectors.
  - Also: `deletePage`, `setAliases`, `upsertSkipped` / `deleteSkipped`, `listRevisions()` → `Map<pageId, revisionId>` over both `pages` and `skipped_pages`, `getPageRow`, `findTitle(title)`.
  - `findTitle` matches case-insensitively on `pages.title`, then on `aliases.alias`.
- [X] T011 [P] Define the `Embedder` interface in `packages/core/src/embed/embedder.ts`, exactly as in contracts/retrieval.md. Create `FakeEmbedder` in `packages/core/src/embed/fake.ts`:
  - deterministic: hashes tokens into 768 dimensions and L2-normalizes
  - takes an `available` flag for C9
- [X] T012 [P] Implement `OllamaEmbedder` in `packages/core/src/embed/ollama.ts`, wrapping `OllamaEmbeddings`:
  - defaults: base URL `http://127.0.0.1:11434`, model `nomic-embed-text`, dimension 768
  - prefixes `search_document: ` and `search_query: `
  - `numThread` from `GC_EMBED_THREADS` when set
  - `isAvailable()` pings `/api/tags` with a 1 s timeout and resolves false on failure
- [X] T013 [P] Add a fixture wiki set in `packages/core/src/testing/fixtures/wiki/`: about 8 DST pages (Boards, Log, Rope, Deerclops/DST, Spider/DST, Science Machine, Winter, Campfire) with sections, plus a redirect alias (`Board` → `Boards`) and a `dst_variant` alias (`Deerclops` → `Deerclops/DST`). Use small real excerpts in CC BY-SA, and add a `README.md` with attribution.
- [X] T014 Create `createFixtureDb()` in `packages/core/src/testing/index.ts`, and re-export `FakeEmbedder` from it (contracts/retrieval.md, "Test support"). It builds a temp `wiki.db` from the T013 fixtures, using `createSchema` + `upsertPage` + `FakeEmbedder`, sets `last_completed_sync_id`, and returns `{ dataDir, cleanup }`. Every core test that needs a DB uses it.
- [X] T015 Add tests in `packages/core/tests/store/db.test.ts` for the following. These come after T008–T010 because they need the fixture helper; write each case before you change its code later.
  - schema creation
  - the `no_data` and `incompatible_data` paths of `assertReadable`, including a damaged file with random bytes
  - `upsertPage` replacing passages with no duplicates

**Checkpoint**: Foundation ready. US1 and US2 can now proceed in parallel.

---

## Phase 3: User Story 1 - Sync Wiki Data Manually (Priority: P1)

**Goal**: `pnpm sync` copies the wiki.gg DST wiki into `wiki.db`. It is incremental, resumable,
atomic and locked.

**Independent Test**: Run sync against fixture MediaWiki responses. Pages become searchable, a
re-run processes 0 pages, and an interrupted run resumes with no duplicate passages.

### Tests for User Story 1 ⚠️ (write first, must fail)

- [ ] T016 [P] [US1] Record MediaWiki fixture responses in `packages/core/tests/fixtures/mediawiki/`. They should include:
  - `generator=allpages&prop=info` pages, with continuation
  - `prop=revisions` batches
  - a redirect, a 429 with `Retry-After`, and a 500
  - DST selection cases (research R1): an `X` + `X/DST` pair with `X/DST` over 500 bytes, an `X/DST` stub of 500 bytes or less, a page with `{{Exclusivity|…|Don't Starve Together}}`, a Shipwrecked-only page with `{{Exclusivity|Shipwrecked}}`, and a page without an exclusivity marker
- [ ] T017 [P] [US1] Test the wikitext converter in `packages/core/tests/source/wikitext.test.ts`:
  - template params become `name: value` lines, e.g. `ingredient1: Log`
  - `[[A|B]]` → `B`
  - `[[File:..]]` and `[[Category:..]]` are removed
  - tags and bold/italic markup are stripped
  - `{{Quotes|…}}`, `{{Navbutton|…}}` and navbox templates produce no text
  - `parseExclusivity(wikitext)` returns the game list from `{{Exclusivity|…}}`, or `null` when there is no marker
- [ ] T018 [P] [US1] Test passage splitting in `packages/core/tests/sync/passages.test.ts`:
  - split on `==` headings, giving the section path `Usage > Crafting` (and `""` for the lead)
  - long sections are split to ≤ 1,200 characters with 150 overlap
  - ordinals are stable
- [ ] T019 [P] [US1] Test the MediaWiki client in `packages/core/tests/source/mediawiki.test.ts`, using an injected fetch:
  - pagination
  - batches of 50 page IDs
  - retry on 429/5xx/network errors with backoff (1 s base, 30 s cap, 8 attempts; fake timers) that honors `Retry-After`
  - `User-Agent` is `gaming-companion-v2/<version>`
  - at most 4 requests in flight
- [ ] T020 [P] [US1] Test the lock in `packages/core/tests/sync/lock.test.ts`:
  - a second acquire while the PID is alive throws `"Another sync is running (pid N)"`
  - a stale PID lock is replaced with a warning
  - release removes the file
- [ ] T021 [US1] Write sync integration tests in `packages/core/tests/sync/sync.test.ts`:
  - the first run reports added/updated/removed/failed counts
  - a re-run processes 0 pages (SC-002)
  - a changed `lastrevid` causes 1 update
  - a page missing upstream is removed and leaves search
  - a redirect is stored as an alias
  - DST selection (research R1):
    - `X/DST` is kept;
    - `X` is not fetched and becomes a `dst_variant` alias of `X/DST`;
    - an `X/DST` stub (≤ 500 bytes) does not shadow `X`;
    - an exclusivity list with DST is kept; one without DST goes to `skipped_pages` as `other_game`;
    - a page with no marker is kept;
    - a re-run does not re-fetch unchanged skipped pages;
    - a kept page that becomes Shipwrecked-only is removed from `pages`
  - the summary reports a skipped count
  - an interruption after batch N (thrown from the fake source), then a re-run, resumes from staging with 0 duplicate `(page_id, ordinal)` rows (SC-003)
  - `wiki.db` is unchanged until publish
  - an unavailable embedder gives `completed_with_errors` with `vectors_missing > 0`, and the next run fills in the vectors

### Implementation for User Story 1

- [ ] T022 [P] [US1] Define the `WikiSource` interface in `packages/core/src/source/wiki-source.ts`:
  - `listPages()` → `{pageId, title, lastRevId, length, isRedirect, redirectTarget?}[]`
  - `fetchPages(pageIds)` → `{pageId, title, revisionId, revisionTime, wikitext, url}[]`
- [ ] T023 [US1] Implement `MediaWikiSource` in `packages/core/src/source/mediawiki.ts` for `https://dontstarve.wiki.gg/api.php`, as in research.md R1/R2:
  - `generator=allpages&gapnamespace=0&gaplimit=500&prop=info`
  - redirects resolved via `prop=redirects`
  - `prop=revisions&rvprop=ids|timestamp|content&rvslots=main&formatversion=2` in batches of 50
  - retry, concurrency and `User-Agent` behavior as tested in T019
- [ ] T024 [P] [US1] Implement `wikitextToText` and `parseExclusivity` in `packages/core/src/source/wikitext.ts` (passes T017).
- [ ] T025 [P] [US1] Implement `splitPassages(title, text)` in `packages/core/src/sync/passages.ts` using `RecursiveCharacterTextSplitter` (chunkSize 1200, overlap 150) per section (passes T018).
- [ ] T026 [P] [US1] Implement `acquireLock(path)` and `release()` in `packages/core/src/sync/lock.ts`, using `open(..., 'wx')` with the PID and start time, and stale detection via `process.kill(pid, 0)` (passes T020).
- [ ] T027 [US1] Implement `runSync({ dataDir, source, embedder, rebuild, limit, onProgress })` in `packages/core/src/sync/sync.ts`:
  1. acquire the lock;
  2. open or resume staging. Resume an existing `wiki.db.staging`; otherwise `VACUUM INTO` from `wiki.db`, or create an empty DB; `--rebuild` deletes staging and starts empty;
  3. insert or resume the `sync_runs` row with status `running`;
  4. diff `listPages()` against `listRevisions()`. Mark shadowed base pages from the listing alone (`X/DST` exists with `length` > 500): store them in `skipped_pages` as `shadowed` and remove them from `pages` if present;
  5. fetch in batches. For each page, apply the exclusivity rule (research R1 rules 3–4): an excluded page goes to `skipped_pages` as `other_game`; a kept page is converted, split and embedded in batches of 32 (one request in flight). Each batch is one transaction;
  6. delete removed pages, and write `redirect` and `dst_variant` aliases;
  7. record `sync_failures`;
  8. set `status` (`completed` / `completed_with_errors`), the counts (including `pages_skipped`) and `last_completed_sync_id`;
  9. run `PRAGMA integrity_check`, then `rename(staging, wiki.db)`;
  10. release the lock in `finally`.

  Passes T021.
- [ ] T028 [US1] Implement the CLI in `packages/core/src/cli/sync.ts`, following contracts/cli.md:
  - parse `--rebuild` and `--limit <n>`
  - progress goes to stderr; the summary goes to stdout, in the documented format
  - exit codes: 0 completed, 1 unexpected error, 2 completed_with_errors, 3 lock held

**Checkpoint**: `pnpm test` passes the US1 suites offline, and `pnpm sync` works against the real wiki (quickstart steps 2–3).

---

## Phase 4: User Story 2 - Provide a Stable Retrieval Contract (Priority: P1)

**Goal**: 002 and 003 can import `createWikiCore` and use `retriever.search` / `pages.getPage`
against the fixture implementation.

**Independent Test**: Contract suite C1–C12 passes for `fixture`. Swapping the implementation by
config needs no caller changes.

### Tests for User Story 2 ⚠️ (write first, must fail)

- [X] T029 [US2] Write the parameterized contract suite in `packages/core/tests/contract/retrieval.contract.test.ts`:
  - covers C1–C12 from contracts/retrieval.md, using `createFixtureDb()` from `src/testing`
  - runs for each name in `["fixture", "maintainer"]`, skipping `maintainer` while its stub throws `not implemented`
  - C9 runs only for `maintainer`
  - C3 boundaries: `query` after trim is 1–500 characters; `k` is an integer from 1 to 50, default 5
- [X] T030 [P] [US2] Write page reader tests in `packages/core/tests/contract/page-reader.test.ts`:
  - case-insensitive match
  - alias → `resolvedFrom`
  - `not_found` with ≤ 5 `suggestions`
  - content over 20,000 characters is truncated with `truncated: true`
  - title validation: 1–255 characters

### Implementation for User Story 2

- [X] T031 [US2] Implement the abstract `WikiRetriever extends BaseRetriever` in `packages/core/src/retrieval/wiki-retriever.ts`:
  - abstract `readonly version: string`
  - limits from `packages/core/src/limits.ts` (`MAX_QUERY_LENGTH = 500`, `MAX_K = 50`, `PAGE_CONTENT_LIMIT = 20_000`)
  - shared `validateQuery` / `validateK` that throw `invalid_query`
  - `_getRelevantDocuments` calls `search()` and maps results to `Document` (`pageContent = excerpt`, `metadata = PassageMetadata & { degraded }`)
  - `lc_namespace` set
- [X] T032 [US2] Implement `FixtureRetriever` in `packages/core/src/retrieval/fixture.ts`:
  - lowercases the query and drops the stopwords listed in contracts/retrieval.md (`a`, `an`, `the`, `how`, `what`, `where`, `when`, `why`, `who`, `which`, `do`, `does`, `did`, `i`, `you`, `to`, `in`, `on`, `of`, `for`, `with`, `is`, `are`, `can`, `get`)
  - returns passages whose text contains every remaining term as a substring, in `passage_id` order, with no scoring
  - `version = "fixture-1"`
  - ranks are 1…n; `degraded: false`
  - excerpts are ≤ 1,200 characters
- [X] T033 [US2] Create the maintainer stub `packages/core/src/retrieval/maintainer/index.ts`:
  - `MaintainerRetriever extends WikiRetriever`, constructed with `{ db, embedder }`
  - `version = "maintainer-0"`; `search()` throws `new Error("not implemented")`
  - a header comment points to Phase 6 and Constitution III
- [X] T034 [US2] Implement `PageReader` in `packages/core/src/retrieval/page-reader.ts`:
  - uses `findTitle`
  - suggestions via an FTS5 prefix match on titles with `ORDER BY title LIMIT 5` (lookup only, not ranking; research R8)
  - truncation at 20,000 characters
  - passes T030
- [X] T035 [US2] Implement `createWikiCore(options)` in `packages/core/src/core.ts`:
  - resolves `dataDir`, `game` (default `dst`) and `retriever` (option, else `GC_RETRIEVER`, else `"fixture"`)
  - embedder defaults to `OllamaEmbedder`
  - opens the DB read-only and runs `assertReadable` lazily on the first call
  - reopens when the inode or mtime of `wiki.db` has changed (research R6)
  - `close()`
- [X] T036 [US2] Export exactly the public API from contracts/retrieval.md in `packages/core/src/index.ts`, including the limit constants. Add a test in `packages/core/tests/contract/public-api.test.ts` that asserts the export names of both `.` and `./testing`.

**Checkpoint**: The contract suite passes for `fixture`. This is the merge point that unblocks 002 and 003 (Constitution: core contracts first).

---

## Phase 5: User Story 3 - Measure Retrieval Quality (Priority: P2)

**Goal**: The maintainer runs the evaluation set, saves runs and compares retrieval versions.

**Independent Test**: Metrics on the fixture data match hand-calculated values; compare reports
the changed questions.

### Tests for User Story 3 ⚠️ (write first, must fail)

- [ ] T037 [P] [US3] Test the metrics in `packages/core/tests/eval/metrics.test.ts` against hand-calculated cases:
  - page-level dedupe (a page's rank is the first passage hit)
  - recall@k = |expected ∩ top-k pages| / |expected|
  - RR = 1/rank of the first expected page, else 0
  - invalid questions are excluded from the averages
  - mean MRR
- [ ] T038 [P] [US3] Test compare in `packages/core/tests/eval/compare.test.ts`:
  - metric deltas
  - questions improved, regressed and newly invalid, by `firstRelevantRank`
  - a warning when `questionSetHash` or `k` differ

### Implementation for User Story 3

- [ ] T039 [P] [US3] Implement pure functions in `packages/core/eval/metrics.ts`: `pageRanks`, `recallAtK`, `reciprocalRank`, `summarize`, `diffRuns` (pass T037, T038).
- [ ] T040 [P] [US3] Write at least 30 questions in `packages/core/eval/retrieval-questions.json` (SC-004), using the schema `{id, query, expectedPages[], tags?}`:
  - `id` is unique and kebab-case
  - `expectedPages` has at least one entry and holds canonical titles of stored DST pages (for example `Deerclops/DST`, not `Deerclops`)
  - cover crafting, mobs, bosses, seasons, characters, food and structures
  - include a validator test in `packages/core/tests/eval/questions.test.ts`
- [ ] T041 [US3] Implement `packages/core/src/cli/eval-retrieval.ts`:
  - flags `--label` (required), `--k` (default 5) and `--retriever`
  - marks questions with missing expected pages as `invalid`
  - writes `packages/core/eval/runs/<ISO-time>-<label>.json` with the fields from data-model.md: `label`, `createdAt`, `retriever`, `retrieverVersion`, `coreCommit`, `k`, `embeddingModel`, `dbSyncId`, `questionSetHash`, `metrics`, `questions[]`
  - prints the summary from contracts/cli.md; exit 0
- [ ] T042 [US3] Implement `packages/core/src/cli/eval-compare.ts`, which prints the output of `diffRuns` as described in contracts/cli.md.
- [ ] T043 [US3] Run `pnpm eval:retrieval --label baseline-fixture --retriever fixture` against the real synced DB and commit the run file to `packages/core/eval/runs/`.

**Checkpoint**: The evaluation harness works end to end on the fixture retriever.

---

## Phase 6: Maintainer Retrieval (FR-008, FR-009, SC-005) — **[MAINTAINER]**

**Purpose**: The maintainer's own retrieval and ranking. Agents MUST NOT implement these tasks;
they may only answer questions or review them if the maintainer asks.

- [ ] T044 [P] [US2] [MAINTAINER] Write the BM25 keyword query over `passages_fts` in `packages/core/src/retrieval/maintainer/keyword.ts`.
- [ ] T045 [P] [US2] [MAINTAINER] Write the KNN vector query over `passage_vectors` using `embedder.embedQuery`, in `packages/core/src/retrieval/maintainer/vector.ts`.
- [ ] T046 [US2] [MAINTAINER] Write RRF fusion and final ranking in `packages/core/src/retrieval/maintainer/fusion.ts`.
- [ ] T047 [US2] [MAINTAINER] Wire up `MaintainerRetriever.search()` in `packages/core/src/retrieval/maintainer/index.ts`. When `embedder.isAvailable()` is false, fall back to keyword-only with `degraded: true` (C9). Set `version` (for example `"maintainer-1"`) and bump it whenever results can change. Unskip the `maintainer` contract tests, including C9 and a keyword search with networking disabled (FR-011). Switch the default retriever in `packages/core/src/core.ts` from `"fixture"` to `"maintainer"`.
- [ ] T048 [US3] [MAINTAINER] Run `pnpm eval:retrieval --label v1-maintainer` and `pnpm eval:compare` against `baseline-fixture`. Record whether SC-005 is met (recall@5 ≥ 0.80, MRR ≥ 0.60) in `packages/core/eval/runs/README.md`.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [ ] T049 [P] Implement `packages/core/src/cli/bench-search.ts`, following contracts/cli.md: 200 queries, printing p50, p95 and the share of queries under 2 s (SC-001). Record the result and the measured first-sync duration in `packages/core/eval/runs/README.md`.
- [ ] T050 [P] Write `packages/core/README.md`. It covers:
  - the public API and the env vars (`GC_DATA_DIR`, `GC_RETRIEVER`, `GC_EMBED_THREADS`)
  - the Ollama prerequisite (`ollama pull nomic-embed-text`)
  - CC BY-SA 4.0 attribution for wiki content
  - which modules are maintainer-owned
- [ ] T051 Run quickstart.md steps 1–4 and 6. Confirm `unshare -rn pnpm test` passes (SC-006), and that `pnpm lint` and `pnpm typecheck` are clean.

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (1)** → **Foundational (2)** → **US1 (3)** and **US2 (4)**, which run in parallel → **US3 (5)** → **Maintainer (6)** → **Polish (7)**.
- US3's offline tests (T037–T040) only need Phase 2. T041–T043 need US2 (`createWikiCore`), and T043 also needs a real sync from US1.

### User Story Dependencies

- **US1**: needs only Foundational. It does not use the retriever.
- **US2**: needs only Foundational. Tests use `createFixtureDb()`, not real sync.
- **US3**: needs US2 for running evaluations. T043 needs data synced by US1.
- **Phase 6**: needs US2 (stub and contract suite) and US3 (evaluation for before/after results, Constitution IV).

### Within Each Story

Tests come before implementation and must fail first. Interfaces come before implementations,
library code before the CLI.

## Parallel Opportunities

- Phase 1: T004 ∥ T005, after T001–T003.
- Phase 2: T006 ∥ T007 ∥ T011 ∥ T012 ∥ T013; then T008 → T009 → T010 → T014 → T015.
- US1 and US2 can be built in parallel by different agents once Phase 2 is done.
- Phase 6: T044 ∥ T045 (maintainer).

### Parallel Example: User Story 1

```bash
Task: "T017 wikitext converter tests in packages/core/tests/source/wikitext.test.ts"
Task: "T018 passage splitting tests in packages/core/tests/sync/passages.test.ts"
Task: "T019 MediaWiki client tests in packages/core/tests/source/mediawiki.test.ts"
Task: "T020 lock tests in packages/core/tests/sync/lock.test.ts"
# then
Task: "T024 wikitextToText in packages/core/src/source/wikitext.ts"
Task: "T025 splitPassages in packages/core/src/sync/passages.ts"
Task: "T026 lock in packages/core/src/sync/lock.ts"
```

### Parallel Example: User Story 2

```bash
Task: "T029 contract suite in packages/core/tests/contract/retrieval.contract.test.ts"
Task: "T030 page reader tests in packages/core/tests/contract/page-reader.test.ts"
```

---

## Implementation Strategy

### MVP First (unblocks 002 and 003)

1. Phase 1 + Phase 2.
2. **Phase 4 (US2)** with the fixture retriever. Stop and validate with the contract suite, then
   open a PR. This is the "public contracts and test implementations merged first" milestone from
   the constitution. Both 002 and 003 can start once it merges.
3. Phase 3 (US1): real sync. Second PR.
4. Phase 5 (US3): evaluation harness and baseline. Third PR.
5. Phase 6: the maintainer works at their own pace, and every ranking change ships with before/after evaluation runs.

### Incremental Delivery

Each PR keeps `pnpm test` green offline. US1 and US2 touch separate files under `src/sync`,
`src/source` and `src/retrieval`, so they can be built in separate worktrees (for example
`feat/shared-wiki-contract` and `feat/shared-wiki-sync`) without conflicts.

---

## Notes

- [P] tasks touch different files and have no dependency on incomplete tasks.
- Tasks marked [MAINTAINER] are excluded from `/speckit-implement`.
- Commit after each task or logical group, using Conventional Commits (AGENTS.md).
