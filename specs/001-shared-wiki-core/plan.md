# Implementation Plan: Shared Wiki Core

**Branch**: `feat/shared-wiki-core` | **Date**: 2026-11-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `specs/001-shared-wiki-core/spec.md`

## Summary

This feature builds `packages/core`, the shared local core that both 002 (the overlay app) and 003
(the MCP server) use. It has three parts:

1. **Sync**: a manually run command that copies the Don't Starve Wiki (`dontstarve.wiki.gg`, CC
   BY-SA 4.0), keeping only the about 2,100 pages that apply to DST, into one SQLite file. Change detection uses revision IDs, and
   writes go to a staging copy that is renamed atomically when the run finishes.
2. **Retrieval**: one retrieval contract (a `BaseRetriever` subclass plus a `PageReader`) with a
   fixture implementation available immediately. The FTS5 and `sqlite-vec` indexes are filled at
   sync time.
3. **Evaluation**: a retrieval evaluation harness (recall@k, MRR, saved and comparable runs).

BM25, vector search, RRF and ranking are **maintainer-owned**. This plan delivers only the stub and
the seams around them; the maintainer's implementation is [004-hybrid-retrieval](../004-hybrid-retrieval/spec.md).

## Technical Context

**Language/Version**: TypeScript ~6.0 on Node 22 LTS (installed 22.23.1); ESM, `module: NodeNext`

**Primary Dependencies**:

- `better-sqlite3`, `sqlite-vec`
- `@langchain/core` (`BaseRetriever`, `Document`)
- `@langchain/textsplitters`
- `@langchain/ollama` (`OllamaEmbeddings`)
- dev: `vitest`, `tsx`

**Storage**: one SQLite file per game at `<dataDir>/dst/wiki.db`, with FTS5 for keywords and
`vec0` (768 dimensions) for vectors. See [data-model.md](data-model.md).

**Testing**: vitest, offline only. Wiki API responses come from JSON fixtures, embeddings from a
fake embedder, and `fetch` is blocked in the test setup.

**Target Platform**: Linux (reference machine) and Windows (the overlay app's target). No
OS-specific code beyond resolving the data directory.

**Project Type**: library plus maintainer CLI, inside a pnpm workspace.

**Performance Goals**:

- SC-001: p95 search under 2 s over the full DST set (about 9k passages).
- Sync throughput is measured and recorded, but has no target.

**Constraints**:

- Reading and keyword search work offline (FR-011).
- No partial data is ever visible to readers (FR-003).
- The wiki is called with at most 4 requests in parallel.
- Default tests use no network and no models (FR-015).

**Scale/Scope**:

- One game and one wiki source.
- About 2,100 DST pages (of 3,280), about 9k passages, a DB of roughly 70–150 MB.
- At least 30 evaluation questions.

No open clarifications remain. Every unknown is resolved in [research.md](research.md) (R1–R10).
One item needs the maintainer's confirmation: **local Ollama with `nomic-embed-text`** as the
embedding backend (R5).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | How this plan complies | Status |
|-----------|------------------------|--------|
| I. Shared core, separate surfaces | All data, storage and retrieval code is in `packages/core`. It has no app or MCP code and no LLM calls. | ✅ |
| II. Local-first retrieval | One SQLite file per game, FTS5, `sqlite-vec` and local Ollama embeddings. RRF is required in the maintainer implementation. No reranking. | ✅ |
| III. Maintainer-authored retrieval | `retrieval/maintainer/` is a stub. Tasks for BM25, KNN, RRF and ranking will be tagged `[MAINTAINER]`. The fixture retriever does no scoring. FTS and vector tables are filled by agent-written plumbing, but never queried by it. | ✅ |
| IV. Measured quality | The evaluation set has at least 30 questions. Recall@k and MRR are reported. Runs are committed under `eval/runs/` for before/after comparison. | ✅ |
| V. Replaceable boundaries | Seams exist only where a change is planned or a test needs one: `WikiRetriever` (fixture → maintainer), `Embedder` (fake for tests), `WikiSource` (fixture HTTP for tests). There is no storage abstraction, because SQLite is fixed. | ✅ |
| VI. Minimal LangChain | The core uses only `@langchain/core`, `@langchain/textsplitters` and `@langchain/ollama`. Retrieval is exposed via `BaseRetriever`. | ✅ |
| VII. Deterministic offline tests | Tests use fixtures and fakes, and `fetch` is blocked. Real-model evaluation and benchmarks are separate scripts. | ✅ |
| Tech: manual sync, no workers | `pnpm sync` only. | ✅ |
| Tech: secrets | None are needed. Ollama is local and the wiki is public. | ✅ |
| Workflow: core first | 002 and 003 depend only on `contracts/retrieval.md` plus the fixture implementation, which this feature merges first. | ✅ |

**Post-design re-check (after Phase 1)**: still passing. The contract adds `search()` beside
`BaseRetriever.invoke()`, so that callers get the `degraded` flag without parsing metadata. It is
still exposed through `BaseRetriever`, as Principle VI requires. No violations, so Complexity
Tracking is empty.

## Project Structure

### Documentation (this feature)

```text
specs/001-shared-wiki-core/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R10
├── data-model.md        # Phase 1: SQLite schema, sync state machine, eval files
├── quickstart.md        # Phase 1: validation steps
├── contracts/
│   ├── retrieval.md     # TypeScript API for 002/003 and contract tests C1–C12
│   └── cli.md           # sync / eval / bench commands
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
pnpm-workspace.yaml            # new: packages/*, apps/* (002 and 003 add their apps there)
package.json                   # add scripts: test (pnpm -r), sync, eval:retrieval, eval:compare, bench:search
packages/core/
├── package.json               # @gaming-companion/core; exports "." and "./testing"; script test
├── src/
│   ├── index.ts               # public API: exactly what contracts/retrieval.md lists
│   ├── core.ts                # createWikiCore, data dir resolution, open/reopen DB
│   ├── errors.ts              # WikiCoreError
│   ├── store/
│   │   ├── db.ts              # open better-sqlite3 + sqlite-vec, schema v1, meta checks
│   │   └── pages.ts           # page, passage and alias reads and writes (no search queries)
│   ├── source/
│   │   ├── wiki-source.ts     # WikiSource interface (listPages, fetchPages)
│   │   ├── mediawiki.ts       # wiki.gg client: allpages + revisions batches, retry/backoff
│   │   └── wikitext.ts        # wikitext → plain text
│   ├── sync/
│   │   ├── sync.ts            # diff, staging, batches, publish (rename)
│   │   ├── lock.ts            # sync.lock
│   │   └── passages.ts        # section split + RecursiveCharacterTextSplitter
│   ├── embed/
│   │   ├── embedder.ts        # Embedder interface
│   │   ├── ollama.ts          # OllamaEmbeddings adapter with nomic prefixes
│   │   └── fake.ts            # deterministic hash embedder (tests)
│   ├── retrieval/
│   │   ├── wiki-retriever.ts  # abstract WikiRetriever, validation, invoke() → search()
│   │   ├── page-reader.ts     # getPage, alias lookup, suggestions, truncation
│   │   ├── fixture.ts         # FixtureRetriever (no scoring)
│   │   └── maintainer/        # [MAINTAINER] BM25, KNN, RRF, ranking
│   │       └── index.ts       # stub that throws "not implemented"
│   ├── testing/               # public test support (contracts/retrieval.md)
│   │   ├── index.ts           # createFixtureDb, FakeEmbedder
│   │   └── fixtures/wiki/     # bundled DST fixture pages (CC BY-SA)
│   └── cli/
│       ├── sync.ts
│       ├── eval-retrieval.ts
│       ├── eval-compare.ts
│       └── bench-search.ts
├── eval/
│   ├── metrics.ts             # recall@k, reciprocal rank, run diff (pure)
│   ├── retrieval-questions.json
│   └── runs/                  # committed run files
└── tests/
    ├── setup.ts               # blocks fetch
    ├── fixtures/              # MediaWiki JSON responses
    ├── contract/              # C1–C12, parameterized by implementation
    ├── sync/                  # first run, re-run, resume, removal, redirect, retry, lock
    ├── source/                # mediawiki client, wikitext conversion
    └── eval/                  # metrics vs hand-calculated values, compare
```

**Structure Decision**: A pnpm workspace with a single `packages/core` package. 002 and 003 will
later add `apps/companion` and `apps/mcp`, which depend on `@gaming-companion/core`. Only
`src/index.ts` is public. The structure follows the existing root `tsconfig.json` and ESLint setup,
so no new lint or TypeScript config is needed beyond adding the workspace package to `include`,
which it already covers.

## Complexity Tracking

No violations to justify.
