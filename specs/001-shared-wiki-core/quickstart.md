# Quickstart: Validate Shared Wiki Core

This guide lists the steps that show the feature works end to end. Commands are defined in
[contracts/cli.md](contracts/cli.md), and the API in [contracts/retrieval.md](contracts/retrieval.md).

## Prerequisites

- Node 22 LTS and pnpm (version from `packageManager`).
- `pnpm install` at the repo root.
- For steps 2–5 only: network access, and a local Ollama with `ollama pull nomic-embed-text`.

## 1. Offline suite (always first)

```bash
pnpm test
```

The suite should pass with networking disabled (for example `unshare -rn pnpm test` on Linux).
This covers:

- sync against fixture wiki responses: first run, an unchanged re-run (0 pages processed), an
  interruption after batch N followed by a resume (0 duplicate passages), a removed page, a
  redirect, and 429 then success;
- the lock held by a second sync;
- contract tests C1–C12 for the `fixture` retriever;
- evaluation metrics against hand-calculated values, an invalid question, and the compare diff.

## 2. First real sync (US1)

```bash
pnpm sync
```

**Expected**: the exit code is 0 or 2, and the summary shows `added ≈ 2,100` and `skipped ≈ 1,150` with failures listed
by title. `wiki.db` exists and `wiki.db.staging` does not.

## 3. Re-sync and interruption (SC-002, SC-003)

```bash
pnpm sync                          # expect: added 0 updated 0 removed 0 (minus upstream edits)
pnpm sync --rebuild & sleep 60; kill -INT $!
pnpm sync                          # expect: resumes; completes; no duplicate passages
sqlite3 "$GC_DATA_DIR/dst/wiki.db" \
  "SELECT page_id, ordinal, COUNT(*) c FROM passages GROUP BY 1,2 HAVING c>1;"   # expect: no rows
```

While the interrupted run is in progress, searching through the API still uses the previous
complete `wiki.db`.

## 4. Contract from a caller (US2)

```ts
const core = createWikiCore();   // "fixture" is the default until T047
await core.retriever.search("how to make boards", { k: 5 });  // results with title/section/url/rank
await core.pages.getPage("boards");                           // { status: "found", ... }
```

When the maintainer's implementation is ready, T047 makes it the default, and the caller code
stays the same (SC-007).

## 5. Evaluation (US3)

```bash
pnpm eval:retrieval --label baseline-fixture --retriever fixture
pnpm eval:retrieval --label v1-maintainer                       # once the maintainer impl exists
pnpm eval:compare packages/core/eval/runs/*baseline-fixture.json packages/core/eval/runs/*v1-maintainer.json
pnpm bench:search                                               # SC-001: p95 < 2 s
```

**Expected**: the report shows recall@5 and MRR overall and per question. The first maintainer run
records whether it meets SC-005 (recall@5 ≥ 0.80, MRR ≥ 0.60).

## 6. Degraded mode

Stop Ollama, then run step 4 with `retriever: "maintainer"`. Keyword results should still come back
with `degraded: true`.
