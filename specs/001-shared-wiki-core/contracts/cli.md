# Contract: Maintainer Commands (CLI)

All commands run from the repo root and are defined as root `package.json` scripts.

## `pnpm sync [--rebuild] [--limit <n>]`

Syncs the wiki into `<dataDir>/dst/wiki.db` (FR-001…FR-005).

| flag | meaning |
|------|---------|
| `--rebuild` | Removes any existing staging file and starts from an empty DB. Use this after an `incompatible_data` error. |
| `--limit <n>` | Processes only the first `n` changed pages, for quick manual checks. The run is still published. |

**stdout** (progress goes to stderr):

```text
Sync #12 completed_with_errors in 14m02s
  added 2124  updated 0  removed 0  skipped 1156  failed 2  vectors missing 0
  failed: "Some Page" (HTTP 500 after 8 attempts), "Other Page" (timeout)
```

| exit code | meaning |
|-----------|---------|
| 0 | `completed` |
| 1 | unexpected error; `wiki.db` is unchanged and staging is kept for resume |
| 2 | `completed_with_errors` (still published) |
| 3 | another sync is running (lock held by a live PID) |

## `pnpm eval:retrieval --label <name> [--k <n>] [--retriever fixture|maintainer]`

Runs `packages/core/eval/retrieval-questions.json` against the synced DB. It writes
`packages/core/eval/runs/<ISO-time>-<label>.json` and prints the following:

```text
retriever=maintainer k=5 questions=32 valid=31 invalid=1
recall@5 0.84   MRR 0.66
invalid: q-017 (expected page "Old Page" not in DB)
worst:   q-004 rr=0.00  q-021 rr=0.20 ...
```

Exit code 0 means the run finished. The command does not fail on low scores: 004 SC-001 is recorded,
not enforced.

## `pnpm eval:compare <runA.json> <runB.json>`

Prints the change in recall@k and MRR, followed by the questions whose `firstRelevantRank` changed
(improved, regressed, or newly invalid). It warns if the `questionSetHash` or `k` values differ.

## `pnpm bench:search`

Runs the SC-001 check on the reference machine: 200 queries (the evaluation set repeated plus
variants) against the synced DB. It prints p50, p95 and the share of queries under 2 s.

## `pnpm test`

Runs `pnpm -r --if-present test`, so every workspace package's offline suite runs: `packages/core`
now, and `apps/*` later. It needs no network, no Ollama and no synced DB.
