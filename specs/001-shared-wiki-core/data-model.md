# Data Model: Shared Wiki Core

**Feature**: `001-shared-wiki-core` | **Date**: 2026-11-08

## Storage file

The store is one SQLite file per game, `<dataDir>/<game>/wiki.db`, where `game` is `dst`.

- `dataDir` defaults to `$XDG_DATA_HOME/gaming-companion` on Linux, or
  `%LOCALAPPDATA%\gaming-companion` on Windows.
- `GC_DATA_DIR` overrides the default.
- Sync writes only to `wiki.db.staging` (see [research.md R6](research.md#r6-atomic-and-resumable-sync)).

## Tables

### `meta` (key/value)

| key | example | rule |
|-----|---------|------|
| `schema_version` | `2` | `1` or `2` is readable; anything else → `incompatible_data`. v2 adds the picture tables of [006 data-model.md](../006-entity-images/data-model.md); sync migrates v1. |
| `game` | `dst` | |
| `source_base_url` | `https://dontstarve.wiki.gg` | |
| `license` | `CC BY-SA 4.0` | |
| `embedding_model` | `nomic-embed-text` | If this differs from the configured model → `incompatible_data` |
| `embedding_dim` | `768` | Fixed size of the `vec0` table |
| `last_completed_sync_id` | `12` | Absent means no sync has completed → `no_data` |

### `pages` — Wiki Page

| column | type | rule |
|--------|------|------|
| `page_id` | INTEGER PK | MediaWiki `pageid` |
| `title` | TEXT UNIQUE NOT NULL | canonical title |
| `url` | TEXT NOT NULL | `<base>/wiki/<title with _>` |
| `revision_id` | INTEGER NOT NULL | MediaWiki `revid`, used for change detection |
| `revision_time` | TEXT NOT NULL | ISO-8601 from the API |
| `wikitext` | TEXT NOT NULL | raw source |
| `content_text` | TEXT NOT NULL | converted plain text, returned by `getPage` |
| `synced_at` | TEXT NOT NULL | ISO-8601, when this row was written (FR-005) |
| `sync_id` | INTEGER NOT NULL | FK → `sync_runs.id` |

Only pages selected by the DST rule are stored here (research R1).

### `aliases` — redirects and shadowed base titles

| column | type | rule |
|--------|------|------|
| `alias` | TEXT PK | redirect title, or the base title `X` of a kept `X/DST` page |
| `page_id` | INTEGER NOT NULL | FK → `pages`, ON DELETE CASCADE |
| `kind` | TEXT NOT NULL | `redirect` \| `dst_variant` |

### `skipped_pages` — pages not stored

| column | type | rule |
|--------|------|------|
| `page_id` | INTEGER PK | MediaWiki `pageid` |
| `title` | TEXT NOT NULL | |
| `revision_id` | INTEGER NOT NULL | `lastrevid` when the page was classified; an unchanged revision is not re-fetched |
| `reason` | TEXT NOT NULL | `other_game` (exclusivity without DST) \| `shadowed` (an `X/DST` page exists) |

### `passages` — Passage

| column | type | rule |
|--------|------|------|
| `passage_id` | INTEGER PK | |
| `page_id` | INTEGER NOT NULL | FK → `pages`, ON DELETE CASCADE |
| `ordinal` | INTEGER NOT NULL | position in the page; UNIQUE(`page_id`, `ordinal`) |
| `section` | TEXT NOT NULL | section path, e.g. `Usage > Crafting`, or `""` for the lead |
| `text` | TEXT NOT NULL | 1–~1,200 characters |
| `has_vector` | INTEGER NOT NULL DEFAULT 0 | 1 when a row exists in `passage_vectors` |

### `passages_fts` — keyword index (FTS5)

`CREATE VIRTUAL TABLE passages_fts USING fts5(title, section, text, tokenize='porter unicode61')` with `rowid = passage_id`

- Sync writes the FTS row in the same transaction as its passage, and deletes it with the passage.
- The **query and ranking over this table are maintainer-owned**. Scaffolding only creates and
  fills it.

### `passage_vectors` — meaning-based index (sqlite-vec)

`CREATE VIRTUAL TABLE passage_vectors USING vec0(passage_id INTEGER PRIMARY KEY, embedding float[768])`

- Rows are written by sync, in the same transaction as their passage.
- The **KNN query is maintainer-owned**.

### `sync_runs` — Sync Run

| column | type | rule |
|--------|------|------|
| `id` | INTEGER PK | |
| `started_at` / `finished_at` | TEXT | `finished_at` is NULL while the run is running |
| `status` | TEXT | see the state machine below |
| `pages_added` / `pages_updated` / `pages_removed` / `pages_failed` | INTEGER | FR-004 |
| `pages_skipped` | INTEGER | rows in `skipped_pages` after this run |
| `vectors_missing` | INTEGER | passages that have no vector after this run |

### `sync_failures`

| column | type |
|--------|------|
| `sync_id` | INTEGER FK |
| `title` | TEXT |
| `error` | TEXT |

## Sync Run state machine

```text
            start (lock acquired)
                    │
                    ▼
               ┌─────────┐   crash / Ctrl-C   ┌──────────────┐
               │ running │ ─────────────────▶ │ interrupted  │ (implicit: staging file + running row)
               └─────────┘                    └──────────────┘
                 │     │                             │ next `sync` resumes the same row
   all pages ok ─┘     └─ some pages failed          ▼
         │                │ or vectors missing    running
         ▼                ▼
    completed     completed_with_errors    ← both: integrity check → rename staging → wiki.db
```

- A run that finishes as `completed_with_errors` is still published. The pages it failed to fetch
  keep their previous content, and those pages are retried on the next sync.
- A run is published only after `PRAGMA integrity_check` passes. Before the rename,
  `last_completed_sync_id` is set to the run's ID inside staging.

## Validation rules

| Input | Rule | Error |
|-------|------|-------|
| search `query` | after trimming, length 1–500 characters | `invalid_query` |
| search `k` | integer from 1 to 50, default 5 | `invalid_query` |
| `getPage` title | 1–255 characters; matched case-insensitively against `pages.title`, then `aliases.alias` | `not_found` (with up to 5 `suggestions`) |
| DB file missing or `last_completed_sync_id` absent | | `no_data` (message names `pnpm sync`) |
| schema, model or dimension mismatch, or the DB cannot be opened | | `incompatible_data` (message: run `pnpm sync --rebuild`) |
| `getPage` content longer than 20,000 characters | content is truncated and the response is marked `truncated: true` | |

## Evaluation entities (files, not tables)

**Evaluation Question**: one entry in `packages/core/eval/retrieval-questions.json`.

```json
{ "id": "craft-boards", "query": "how to make boards", "expectedPages": ["Boards"], "tags": ["crafting"] }
```

- `id` is unique and kebab-case.
- `expectedPages` has at least one entry and holds canonical titles.

**Evaluation Run**: one file, `packages/core/eval/runs/<ISO-time>-<label>.json`.

| field | meaning |
|-------|---------|
| `label`, `createdAt`, `retriever`, `retrieverVersion`, `coreCommit`, `k`, `embeddingModel`, `dbSyncId`, `questionSetHash` | identify the run; `retrieverVersion` is `retriever.version`, and `coreCommit` is `git rev-parse --short HEAD`, or `"unknown"` |
| `metrics` | `{ recallAtK, mrr, validCount, invalidCount }` |
| `questions[]` | `{ id, status: "ok"\|"invalid", recallAtK, reciprocalRank, firstRelevantRank \| null, topPages[] }` |

Two runs are comparable only when their `questionSetHash` values are equal. Otherwise compare warns
and matches questions by `id`.

## Relationships

```text
sync_runs 1──* pages 1──* passages 1──0..1 passage_vectors
                 │                 └──1 passages_fts row
                 └──* aliases          skipped_pages (standalone)
```
