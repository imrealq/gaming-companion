# Tasks: Hybrid Retrieval

**Input**: [spec.md](spec.md), and the design documents of
[001-shared-wiki-core](../001-shared-wiki-core/) (contracts/retrieval.md, data-model.md, research.md).

**Prerequisites**: 001 merged, and a full `pnpm sync` with `nomic-embed-text` pulled, so that every
passage has a vector.

These tasks were Phase 6 (T044–T048) and step 6 of T051 in 001.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: can run in parallel (different files, no dependencies)
- **[MAINTAINER]**: agents MUST NOT implement these tasks; they may only answer questions or review
  them if the maintainer asks (Constitution III).

---

## Phase 1: Maintainer Retrieval (FR-001–FR-005, SC-001, SC-003) — **[MAINTAINER]**

- [ ] T001 [P] [US1] [MAINTAINER] Write the BM25 keyword query over `passages_fts` in `packages/core/src/retrieval/maintainer/keyword.ts`. (was 001 T044)
- [ ] T002 [P] [US1] [MAINTAINER] Write the KNN vector query over `passage_vectors` using `embedder.embedQuery`, in `packages/core/src/retrieval/maintainer/vector.ts`. (was 001 T045)
- [ ] T003 [US1] [MAINTAINER] Write RRF fusion and final ranking in `packages/core/src/retrieval/maintainer/fusion.ts`. (was 001 T046)
- [ ] T004 [US1] [US2] [MAINTAINER] Wire up `MaintainerRetriever.search()` in `packages/core/src/retrieval/maintainer/index.ts`. When `embedder.isAvailable()` is false, fall back to keyword-only with `degraded: true` (C9). Set `version` (for example `"maintainer-1"`) and bump it whenever results can change. Unskip the `maintainer` contract tests, including C9 and a keyword search with networking disabled (FR-005). Switch the default retriever in `packages/core/src/core.ts` from `"fixture"` to `"maintainer"`. (was 001 T047)
- [ ] T005 [US1] [MAINTAINER] Run `pnpm eval:retrieval --label v1-maintainer` and `pnpm eval:compare` against `baseline-fixture`. Record whether SC-001 is met (recall@5 ≥ 0.80, MRR ≥ 0.60) in `packages/core/eval/runs/README.md`. (was 001 T048)

---

## Phase 2: Validation

- [ ] T006 Validate the maintainer retriever:
  - Degraded mode (was 001 quickstart step 6): stop Ollama, then run 001 quickstart step 4. Keyword results still come back with `degraded: true`.
  - `pnpm bench:search` with the maintainer retriever: p95 under 2 s (SC-002). Record the result in `packages/core/eval/runs/README.md`.
  - `unshare -rn pnpm test` passes, and `pnpm lint` and `pnpm typecheck` are clean.
  - Rerun the 002 and 003 quickstart search scenarios that were written for the fixture retriever.
- [ ] T007 Run the 002 answer evaluation baseline with the maintainer retriever: `OLLAMA_API_KEY=... pnpm --filter @gaming-companion/companion eval run` on fully synced data. Commit the run in `apps/companion/eval/runs/`, and write its totals against 002 SC-003, SC-005 and SC-006 in the pull request description. From then on, every 002 prompt or model change includes a before and after compare (Constitution IV). (was 002 T054)
  - Compare with the fixture-retriever runs from 006 (`apps/companion/eval/runs/2026-11-09T15-00-13.836Z-gemma4-31b.json`, prompt v1, and `…15-01-56.620Z…`, prompt v2): grounded 41.7% and 33.3% of 12, far below 002 SC-005 (≥ 90%). See 006 research.md R9 for why. Better search should fix the failures caused by missing passages; it will not fix the two below, which need a prompt or answer-loop spec if they remain after this run.

---

## Dependencies & Execution Order

- T001 ∥ T002 → T003 → T004 → T005 → T006.
- T007 needs T004 (the maintainer retriever is the default) and 002 merged.
- Every later ranking change ships with before/after evaluation runs (Constitution IV).
