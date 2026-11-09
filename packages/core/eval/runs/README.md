# Evaluation and benchmark records

Run files in this directory are written by `pnpm eval:retrieval` and committed, so that every
retrieval or ranking change ships with before/after results (Constitution IV). Compare two runs
with `pnpm eval:compare <runA.json> <runB.json>`.

## Runs

| run | retriever | recall@5 | MRR | notes |
|-----|-----------|----------|-----|-------|
| `2026-11-08T17-32-34-110Z-baseline-fixture.json` | `fixture-1` | 0.25 | 0.13 | Substring match with no scoring; a floor, not a target. |

004 SC-001 (first maintainer version: recall@5 ≥ 0.80 and MRR ≥ 0.60) is recorded here by 004 T005.

## Reference machine

Ryzen 5 7520U (4 cores / 8 threads), 14 GB RAM, no dedicated GPU, Node 22.23.1.

### First sync (2026-11-09, sync #1)

- Listing and fetching the wiki: **2m41s**.
  - 6,590 listed pages (including redirects); 2,123 added, 1,157 skipped.
  - 22,427 passages; `wiki.db` is about 81 MB without vectors.
- Embedding was **not measured yet**: `nomic-embed-text` was not pulled, so the run finished
  `completed_with_errors` with 22,427 vectors missing. The next `pnpm sync` after
  `ollama pull nomic-embed-text` fills them in without re-fetching pages. Record its duration here.
  - The plan estimated about 9k passages; the real count is about 2.5× higher, so embedding will take
    longer than the 10–30 minute estimate in research R5.

### `pnpm bench:search` (SC-001: p95 under 2 s)

| date | retriever | p50 | p95 | under 2 s |
|------|-----------|-----|-----|-----------|
| 2026-11-09 | `fixture-1` | 15.5 ms | 41.6 ms | 100% |

The fixture retriever runs no embedding. Re-run once the maintainer retriever is the default, since
query embedding is the expected bottleneck.
