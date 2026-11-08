---

description: "Task list for 003 Local Wiki MCP Server"
---

# Tasks: Local Wiki MCP Server

**Input**: Design documents from `/specs/003-local-wiki-mcp/`

**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md),
[data-model.md](data-model.md), [contracts/mcp-tools.md](contracts/mcp-tools.md),
[quickstart.md](quickstart.md)

**Tests**: Included. The spec requires protocol tests (SC-002) and an offline default suite
(FR-007, SC-004).

**Organization**: The spec has one user story (US1, P1). It is the whole feature and the MVP.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story the task belongs to (US1)
- Paths are relative to the repo root. The app lives in `apps/mcp` (plan.md, Project Structure).

## Open Coordination Items (from research R8)

These are decisions still to be merged with 001. None blocks the tasks below; each task notes its
fallback. Re-check them at T001.

| # | Item | Current fallback in these tasks | If 001 changes |
|---|------|---------------------------------|----------------|
| 4 | Page paging (`offset`) is not in the core contract | `get_wiki_page` returns `hasMore = page.truncated` and no `offset` (T014) | Decide after quickstart scenario 4 (T021); any change starts in 001 |

Items 1 (`WikiCoreError` codes), 2 (`GC_DATA_DIR`), 3 (`MAX_QUERY_LENGTH`), 5 (`@gaming-companion/core/testing`), 6 (`apps/*` in the workspace) and 7 (root `test` = `pnpm -r`) are resolved in 001.

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Create the `apps/mcp` workspace app on top of merged 001.

- [X] T001 Check the gate, then create the worktree:
  - On `main`, confirm that 001 is merged up to its US2 checkpoint. `packages/core/src/index.ts` must export `createWikiCore`, `WikiCore`, `WikiRetriever`, `SearchResponse`, `GetPageResult`, `WikiPageView`, `WikiCoreError` and `MAX_QUERY_LENGTH`, and `@gaming-companion/core/testing` must export `createFixtureDb` and `FakeEmbedder`.
  - Re-check the Open Coordination Items table above against `packages/core/src/index.ts`, and update this file if any item changed.
  - Run `git worktree add .worktree/feat/local-wiki-mcp -b feat/local-wiki-mcp main`. Do all later tasks in that worktree.
  - **2026-11-09**: 001 was complete through US2 (T036) but not yet merged to `main`, so this branch is stacked on `feat/shared-wiki-core`. Rebase it onto `main` once 001 merges.
- [X] T002 Confirm that `pnpm-workspace.yaml` already lists `"apps/*"` (001 T001); do not change it. Create `apps/mcp/package.json`:
  - name `@gaming-companion/mcp`, `"type": "module"`, `"private": true`
  - scripts `"start": "tsx src/main.ts"` and `"test": "vitest run"`
  - dependency `"@gaming-companion/core": "workspace:*"`
- [X] T003 Add dependencies with `pnpm --filter @gaming-companion/mcp add`, then commit `pnpm-lock.yaml`:
  - runtime: `@modelcontextprotocol/sdk@^1.32.2`, `zod@^4`
  - dev: `vitest`, `tsx`, at the same versions as `packages/core/package.json`
- [X] T004 [P] Create `apps/mcp/vitest.config.ts` with `setupFiles: ["tests/setup.ts"]`. Create `apps/mcp/tests/setup.ts`, which replaces `globalThis.fetch` with a function that throws `"network disabled in tests"`, as in `packages/core/tests/setup.ts` (FR-007, SC-004).
- [X] T005 [P] In `eslint.config.ts`, add an override for `apps/mcp/src/**` that sets `no-console` to `["error", { allow: ["error"] }]`. stdout is reserved for MCP protocol messages (research R1). Keep all other rules unchanged.
- [X] T006 Confirm that the root `test` script is `pnpm -r --if-present test` (001 T003), without changing it, and that `pnpm test` runs both `packages/core` and `apps/mcp`.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared result helpers and the test double that both tools and all tests use.

**⚠️ CRITICAL**: US1 work cannot begin until this phase is complete.

- [X] T007 [P] Create `apps/mcp/src/tool-result.ts`:
  - `okResult(value)` returns `{ structuredContent: value, content: [{ type: "text", text: JSON.stringify(value) }] }` (research R4).
  - `errorResult(err)` returns `{ isError: true, content: [{ type: "text", text }] }`:
    - if `err instanceof WikiCoreError` (any code: `no_data`, `incompatible_data`, `invalid_query`), `text` is `err.message` unchanged
    - otherwise, `text` is `Internal error while reading the wiki. See server logs.`, and the error stack is written with `console.error`
  - Do not repeat sync command names or limits from the core (research R5).
- [X] T008 [P] Create the test double `apps/mcp/tests/fake-core.ts`:
  - `createFakeCore({ search?, getPage? })` returns a `WikiCore`.
  - `retriever` is a small `WikiRetriever` subclass that sets `lc_namespace` and delegates `search(query, options)` to the given function.
  - `pages.getPage(title)` delegates to the given function.
  - Defaults: `search` resolves `{ results: [], degraded: false }`, and `getPage` resolves `{ status: "not_found", suggestions: [] }`.
  - It records every call's arguments so that tests can assert `k` and `query`.
  - Also export `sampleResult(overrides)`, which builds a `SearchResult` with all `PassageMetadata` fields (`rank`, `pageId`, `passageId`, `title`, `section`, `url`).

**Checkpoint**: Helpers compile with `pnpm typecheck`.

---

## Phase 3: User Story 1 - Answer a Game Question in Claude Code (Priority: P1) 🎯 MVP

**Goal**: Claude Code starts `dst-wiki` over stdio, calls `search_wiki` and `get_wiki_page`, and
gets typed, size-limited results or clear errors from the local core, with no LLM and no network.

**Independent Test**: Run `pnpm --filter @gaming-companion/mcp test` with networking disabled. An
MCP client then gets:

- the expected search results, page content, no-results and not-found responses
- clear errors for missing data, damaged data and invalid input
- the same tool list over real stdio

### Tests for User Story 1

> Write these tests first, and make sure they fail before T013–T016. Every protocol test connects
> through a shared helper `connect(core)` in `apps/mcp/tests/fake-core.ts`. The helper creates
> `InMemoryTransport.createLinkedPair()`, connects `createServer(core)` and a `Client`, and returns
> the client.

- [X] T009 [P] [US1] Write `apps/mcp/tests/search-wiki.test.ts`, covering acceptance scenarios 1 and 4:
  - Two fake results produce `status: "ok"`, `degraded: false`, and `results[i]` with exactly `rank`, `title`, `section`, `excerpt` and `url`, in core order. `pageId` and `passageId` are absent.
  - `structuredContent` deep-equals `JSON.parse(content[0].text)`.
  - An empty core result produces `status: "no_results"`, `results: []` and `isError` not set.
  - A core response with `degraded: true` produces `degraded: true`.
  - With `k` omitted, the core receives `{ k: 5 }`. With `k: 10`, it receives `{ k: 10 }`.
  - `section: ""` (the lead section) is passed through as `""`.
  - A `query` of `MAX_QUERY_LENGTH + 1` characters returns `isError: true` without calling the core.
- [X] T010 [P] [US1] Write `apps/mcp/tests/get-wiki-page.test.ts`, covering acceptance scenario 2 and the long-page edge case:
  - A `found` page produces `status: "found"` with `title`, `url`, `content`, `hasMore: false` and no `resolvedFrom`.
  - `truncated: true` produces `hasMore: true`.
  - A page with `resolvedFrom: "Board"` passes `resolvedFrom` through.
  - `not_found` with `suggestions: ["Boards"]` produces `status: "not_found"`, `title` as requested, `suggestions: ["Boards"]`, and `isError` not set.
- [X] T011 [P] [US1] Write `apps/mcp/tests/errors.test.ts`, covering the spec edge cases. For both tools:
  - `WikiCoreError` `no_data` produces `isError: true`, and the text contains `pnpm sync`.
  - `incompatible_data` produces `isError: true`, and the text equals the core message.
  - `invalid_query` produces `isError: true`, and the text equals the core message.
  - A plain `Error("boom")` produces `isError: true` with the generic message, and the text does not contain `boom`.
  - `search_wiki` with `query: "   "`, `k: 0` or `k: 11`, and `get_wiki_page` with `title: ""`, return `isError: true` and do not call the core.
  - After each error, a following valid call still succeeds (the server does not crash).
- [X] T012 [P] [US1] Write `apps/mcp/tests/tools.test.ts`, covering acceptance scenario 3 and FR-004:
  - `tools/list` returns exactly `search_wiki` and `get_wiki_page`, each with an `inputSchema` and an `outputSchema`.
  - The `search_wiki` description contains "English", "only from the returned", "url" (cite), "player's language" and "degraded", matching rules 1–4 in contracts/mcp-tools.md.
  - The `search_wiki` description also contains "/DST" (rule 5).
  - The `get_wiki_page` description contains "hasMore" and "search_wiki".
  - Both tools have `annotations` with `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true` and `openWorldHint: false`.

### Implementation for User Story 1

- [X] T013 [P] [US1] Implement `apps/mcp/src/search-wiki.ts`. It exports `registerSearchWiki(server, core)`, which calls `server.registerTool("search_wiki", …)`:
  - The description is copied verbatim from contracts/mcp-tools.md.
  - Input: `query: z.string().trim().min(1).max(MAX_QUERY_LENGTH)` (imported from `@gaming-companion/core`) and `k: z.number().int().min(1).max(10).default(5)`.
  - Annotations and title as in contracts/mcp-tools.md ("Annotations").
  - The output schema matches the Search Tool Response in data-model.md: `status` enum `["ok", "no_results"]`; `results` of `{ rank, title, section, excerpt, url }`.
  - Call `core.retriever.search(query, { k })` and map each `SearchResult` to `{ rank: metadata.rank, title: metadata.title, section: metadata.section, excerpt, url: metadata.url }`. Do not reorder, filter or rescore (Constitution III).
  - Return `okResult(...)`, or `errorResult(err)` on any throw.
- [X] T014 [P] [US1] Implement `apps/mcp/src/get-wiki-page.ts`. It exports `registerGetWikiPage(server, core)`, which calls `server.registerTool("get_wiki_page", …)`:
  - The description is copied verbatim from contracts/mcp-tools.md.
  - Input: `title: z.string().trim().min(1)`. There is no `offset` (Open Coordination Item 4).
  - Annotations and title as in contracts/mcp-tools.md ("Annotations").
  - The output schema has `status` enum `["found", "not_found"]` plus optional `title`, `url`, `content`, `hasMore`, `resolvedFrom` and `suggestions`.
  - Call `core.pages.getPage(title)`:
    - `found` maps to `{ status: "found", title: page.title, url: page.url, content: page.content, hasMore: page.truncated }`, plus `resolvedFrom` only when it is set.
    - `not_found` maps to `{ status: "not_found", title, suggestions }`.
  - Return `okResult(...)`, or `errorResult(err)` on any throw.
- [X] T015 [US1] Implement `createServer(core: WikiCore): McpServer` in `apps/mcp/src/server.ts`:
  - `new McpServer({ name: "dst-wiki", version })`, with `version` read from `apps/mcp/package.json`
  - calls `registerSearchWiki` and `registerGetWikiPage`
  - imports only from `@gaming-companion/core`'s public entry, the SDK and local files
  - after this task, T009–T012 pass
- [X] T016 [US1] Implement `apps/mcp/src/main.ts`:
  - `const core = createWikiCore()`, with no options (the core reads `GC_DATA_DIR` and `GC_RETRIEVER`; research R7)
  - `await createServer(core).connect(new StdioServerTransport())`
  - on `SIGINT` or `SIGTERM`: `core.close()`, then exit 0
  - write nothing to stdout
- [X] T017 [US1] Write `apps/mcp/tests/stdio.test.ts` (research R10):
  - Spawn `tsx src/main.ts` through `StdioClientTransport` from the SDK, with `env` `GC_DATA_DIR=<empty temp dir>` and `GC_RETRIEVER=fixture`, and with `cwd` `apps/mcp`.
  - Assert that `tools/list` returns both tools.
  - Assert that `search_wiki { query: "boards" }` returns `isError: true` with text containing `pnpm sync`.
  - Assert that a second `tools/list` still succeeds.
  - Close the client and remove the temp dir in `afterAll`.
  - Also write `apps/mcp/tests/fixture-core.test.ts`: `createServer(createWikiCore({ dataDir, retriever: "fixture", embedder: new FakeEmbedder() }))` with `dataDir` from `createFixtureDb()` (`@gaming-companion/core/testing`), over `InMemoryTransport`. `search_wiki { query: "how to craft boards" }` returns `status: "ok"` with a result whose title contains `Boards` (stopwords dropped). `get_wiki_page { title: "Deerclops" }` returns `found` with title `Deerclops/DST` and `resolvedFrom: "Deerclops"`.
- [X] T018 [P] [US1] Write `apps/mcp/README.md` (SC-001):
  - prerequisites and `pnpm sync`
  - the `claude mcp add --scope user dst-wiki -- pnpm --silent --dir <repo> --filter @gaming-companion/mcp start` command from quickstart.md
  - how to allow both tools once: add `mcp__dst-wiki__search_wiki` and `mcp__dst-wiki__get_wiki_page` to `permissions.allow` in `~/.claude/settings.json`
  - a note that until 004 T004 the core uses the fixture retriever, so short queries work best, and that the maintainer retriever needs a local Ollama with `nomic-embed-text`
  - `claude mcp list` to verify, and `claude mcp remove --scope user dst-wiki`
  - a link to `specs/003-local-wiki-mcp/contracts/mcp-tools.md`

**Checkpoint**: `pnpm --filter @gaming-companion/mcp test` passes, and Claude Code can connect to
`dst-wiki`.

---

## Phase 4: Polish & Cross-Cutting Concerns

- [X] T019 Run `pnpm lint`, `pnpm typecheck` and `pnpm test` from the repo root, and fix any failures in `apps/mcp`.
- [X] T020 Prove SC-004 and SC-003:
  - Run `unshare -rn pnpm --filter @gaming-companion/mcp test` (networking disabled); it must pass.
  - Run `rg "@gaming-companion/core/|packages/core|apps/companion" apps/mcp/src`; it must find nothing. This shows that the code imports only the public core entry and nothing from the companion app (FR-006).
  - Run `rg -i "anthropic|openai|ollama|api[_-]?key" apps/mcp/src`; it must find nothing (FR-005).
- [ ] T021 Run quickstart.md sections 3 and 4 in Claude Code against a real `pnpm sync` DB, and record the results in the PR description:
  - the time taken for SC-001 (target: under 5 minutes)
  - whether scenario 4 showed that `offset` paging is needed (Open Coordination Item 4)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Gate**: 001 is merged to `main` up to its US2 checkpoint (T001).
- **Setup (Phase 1)**:
  - T001 comes first.
  - T002 needs T001; T003 needs T002.
  - T004 and T005 run in parallel after T003.
  - T006 needs T002.
- **Foundational (Phase 2)**: T007 and T008 run in parallel after T003.
- **US1 (Phase 3)**:
  - T009–T012 run in parallel after T008.
  - T013 and T014 run in parallel after T007.
  - T015 needs T013 and T014; T016 needs T015.
  - T017 needs T016.
  - T018 can run any time after T002.
- **Polish (Phase 4)**:
  - T019 and T020 need all of US1.
  - T021 needs T018 and a real sync DB.

### Parallel Opportunities

- T004 ∥ T005
- T007 ∥ T008
- T009 ∥ T010 ∥ T011 ∥ T012
- T013 ∥ T014
- T018 alongside any US1 task

## Parallel Example: User Story 1

```bash
# Tests, after T008:
Task: "search_wiki protocol tests in apps/mcp/tests/search-wiki.test.ts"
Task: "get_wiki_page protocol tests in apps/mcp/tests/get-wiki-page.test.ts"
Task: "error mapping tests in apps/mcp/tests/errors.test.ts"
Task: "tools/list and description tests in apps/mcp/tests/tools.test.ts"

# Tools, after T007:
Task: "search_wiki in apps/mcp/src/search-wiki.ts"
Task: "get_wiki_page in apps/mcp/src/get-wiki-page.ts"
```

## Implementation Strategy

### MVP (US1 is the whole feature)

1. Check the 001 gate and the Open Coordination Items (T001).
2. Phase 1 → Phase 2.
3. Write the US1 tests (T009–T012) and see them fail.
4. Implement T013–T016 until they pass, then add the stdio test (T017) and the README (T018).
5. Polish (T019–T021), then open a PR from `feat/local-wiki-mcp`. A human merges it.

### Merging with 001 and 002

- This feature may run concurrently with 002. Both edit `pnpm-workspace.yaml` (`apps/*`) and the
  root `test` script, so the second PR to merge resolves those two lines.
- If 001 adds `MAX_QUERY_LENGTH`, a fixture-DB helper or page `offset`, apply the "If 001 changes"
  column of the coordination table as a follow-up commit.

## Notes

- No task in this feature writes retrieval, fusion or ranking logic (Constitution III).
- `[P]` tasks touch different files and have no dependency on incomplete tasks.
- Commit after each task or logical group, using Conventional Commits (AGENTS.md).
