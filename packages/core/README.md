# @gaming-companion/core

The shared local core for Gaming Companion v2: Don't Starve Together wiki data, manual sync,
retrieval and retrieval evaluation. The companion overlay (002) and the local wiki MCP server (003)
use it only through the public API below.

## Public API

```ts
import { createWikiCore } from '@gaming-companion/core';

const core = createWikiCore();               // options: { game, dataDir, retriever, embedder }
const { results, degraded } = await core.retriever.search('how to make boards', { k: 5 });
const page = await core.pages.getPage('Deerclops');  // { status: 'found', page } | { status: 'not_found', suggestions }
core.close();
```

- `core.retriever` is a LangChain `BaseRetriever`, so `core.retriever.invoke(query)` returns
  `Document[]` with the same passages.
- Errors are `WikiCoreError` with `code` `invalid_query`, `no_data` (run `pnpm sync`) or
  `incompatible_data` (run `pnpm sync --rebuild`).
- Limits: `MAX_QUERY_LENGTH` (500), `MAX_K` (50) and `PAGE_CONTENT_LIMIT` (20,000 characters).
- The full contract is `specs/001-shared-wiki-core/contracts/retrieval.md`.

### Test support

`@gaming-companion/core/testing` exports `createFixtureDb()` and `FakeEmbedder` for other packages'
tests:

```ts
const { dataDir, cleanup } = createFixtureDb();
const core = createWikiCore({ dataDir, retriever: 'fixture', embedder: new FakeEmbedder() });
```

## Environment variables

| variable | meaning |
|----------|---------|
| `GC_DATA_DIR` | Data directory. Default: `$XDG_DATA_HOME/gaming-companion` (or `~/.local/share/gaming-companion`) on Linux, `%LOCALAPPDATA%\gaming-companion` on Windows. The DB is `<dataDir>/dst/wiki.db`. |
| `GC_RETRIEVER` | `fixture` (default) or `maintainer`. |
| `GC_EMBED_THREADS` | Thread count for Ollama embeddings (`numThread`). Unset uses Ollama's default. |

## Commands (from the repo root)

| command | what it does |
|---------|--------------|
| `pnpm sync [--rebuild] [--limit <n>]` | Syncs the wiki into `wiki.db`. Incremental, resumable after an interruption, and published atomically. Exit codes: 0 completed, 1 error, 2 completed with errors, 3 another sync is running. |
| `pnpm eval:retrieval --label <name> [--k <n>] [--retriever fixture\|maintainer]` | Runs `eval/retrieval-questions.json` and saves a run in `eval/runs/`. |
| `pnpm eval:compare <runA.json> <runB.json>` | Prints metric deltas and the questions whose rank changed. |
| `pnpm bench:search` | 200 searches against the synced DB; prints p50, p95 and the share under 2 s. |
| `pnpm test` | Offline test suite: no network, no Ollama and no synced DB. |

## Ollama

Sync and meaning-based search use a local [Ollama](https://ollama.com) with `nomic-embed-text`:

```bash
ollama pull nomic-embed-text
```

Without it, sync still stores every page and keyword search still works. The run ends as
`completed_with_errors` with vectors missing, and the next sync fills them in.

## Maintainer-owned modules

Keyword retrieval (BM25 over `passages_fts`), vector retrieval (KNN over `passage_vectors`), RRF
fusion and ranking are written by the maintainer (Constitution III). They live in
`src/retrieval/maintainer/`, which is a stub until then. Everything else (sync, storage, the fixture
retriever, page reading and evaluation tooling) is scaffolding.

## Wiki content license

Wiki content comes from the [Don't Starve Wiki](https://dontstarve.wiki.gg) and is licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Every stored page and every search
result keeps its source URL for attribution. The synced database is a local cache and is not
redistributed by this project.
