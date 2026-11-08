# Research: Local Wiki MCP Server

**Feature**: `003-local-wiki-mcp` | **Date**: 2026-11-08

This plan builds on Shared Wiki Core:

- [`../001-shared-wiki-core/research.md`](../001-shared-wiki-core/research.md), mainly R5 (degraded
  mode), R8 (contract shape) and R10 (tooling)
- [`../001-shared-wiki-core/contracts/retrieval.md`](../001-shared-wiki-core/contracts/retrieval.md),
  the TypeScript API that 003 imports

Open coordination items with 001 are collected in R8.

## R1. MCP SDK and transport

- **Decision**: Use `@modelcontextprotocol/sdk` 1.x (1.32.2 on 2026-11-08) with `McpServer`,
  `registerTool` and `StdioServerTransport`. Schemas use `zod` 4 (the SDK accepts
  `^3.25 || ^4.0`).
- **Rationale**: It is the official TypeScript SDK. FR-008 limits the first release to stdio, so
  no HTTP code is added.
- **Alternatives considered**:
  - `fastmcp`: adds a layer this feature does not need.
  - A hand-written JSON-RPC loop: more code, and protocol details would have to be tested by hand.
- **stdout rule**: stdio uses stdout for protocol messages. The server never writes to stdout, and
  diagnostics go to stderr. An ESLint `no-console` rule (allowing only `console.error`) enforces
  this for `apps/mcp`.

## R2. Tool set

- **Decision**: Two tools.
  - `search_wiki` maps to `core.retriever.search(query, { k })` (FR-002).
  - `get_wiki_page` maps to `core.pages.getPage(title)` (FR-003).
- **Rationale**: They match 001's two contracts one to one. More tools (recipes, categories) would
  be speculative (Constitution V).
- **Alternatives considered**: MCP resources for pages. Claude Code exposes resources through `@`
  mentions, but the host model cannot fetch them on its own as reliably as it calls a tool.

## R3. Tool description (FR-004)

- **Decision**: The `search_wiki` description tells the host, in English:
  1. The wiki is in English. Translate the player's question into a short English query.
  2. Answer only from the returned wiki content. If it does not contain the answer, say so.
  3. Cite the source link and reply in the player's language.
  4. If `degraded` is true, results come from keyword search only.
- **Rationale**: Queries reach the core in English (001 R5 relies on this), and FR-004 gives this
  duty to the host through the description.
- The exact text is in [contracts/mcp-tools.md](contracts/mcp-tools.md), and a test asserts each
  rule.

## R4. Response format

- **Decision**: Each tool declares an `outputSchema` and returns `structuredContent`. The same
  object is also returned as JSON in one `text` content block, as the MCP spec recommends for
  clients that only read text.
- **Rationale**: Protocol tests can assert typed fields instead of matching prose (SC-002), and the
  SDK validates output against the schema.
- **Alternatives considered**: Markdown text only. It is shorter for the model, but tests become
  string matching and the shape is not part of any contract.

## R5. Errors and outcomes

| Situation | Core result (001) | Tool result | `isError` |
|-----------|-------------------|-------------|-----------|
| Results found | `SearchResponse` with results | `status: "ok"` | false |
| No results | `results: []` | `status: "no_results"` | false |
| Page found | `{ status: "found", page }` | `status: "found"` | false |
| Page missing | `{ status: "not_found", suggestions }` | `status: "not_found"` + `suggestions` | false |
| No synced data | `WikiCoreError("no_data")` | core message (names `pnpm sync`) | true |
| Damaged or incompatible data | `WikiCoreError("incompatible_data")` | core message (names `pnpm sync --rebuild`) | true |
| Empty or too-long query, bad `k` | `WikiCoreError("invalid_query")` or a zod error | validation message | true |
| Any other exception | e.g. maintainer stub `not implemented` | generic message; details on stderr | true |

- **Decision**: "No results" and "not found" are normal answers, not errors, so the host can tell
  the player that the wiki does not cover the topic. `WikiCoreError` messages pass through
  unchanged, so the sync command names stay in 001. The process never crashes on a tool error.
- **Validation**:
  - The zod schema checks only `query` non-empty after trim and `k` within 1–10. That `k` cap is
    stricter than the core's 1–50.
  - The core enforces the 500-character query limit (001 C3). 003 does not repeat that number.
    The core's `invalid_query` error is mapped like any other `WikiCoreError` (see R8 item 3).

## R6. Response size limits

- **Decision**:
  - `search_wiki`: `k` defaults to 5, with a maximum of 10. Each excerpt is at most 1,200
    characters (001 contract), so a response is at most about 12,000 characters of excerpt.
  - `get_wiki_page`: the core already returns at most 20,000 characters with `truncated: true`
    (001 contract). 003 passes `truncated` through as `hasMore`, and the description tells the
    host to use `search_wiki` to find sections beyond that point.
- **Rationale**:
  - Claude Code warns when tool output exceeds 10,000 tokens and cuts output at
    `MAX_MCP_OUTPUT_TOKENS` (25,000 by default). 20,000 characters is about 5,000 tokens, which
    stays below both.
  - The spec edge case requires only "stay within a documented size limit and indicate that more
    content is available".
- **Alternatives considered**: An `offset` parameter for paging. The core contract has no offset,
  and 003 would have to change 001 to add one. It is deferred until real use shows that search
  cannot reach the later sections (see R8 item 4).

## R7. Composition and replaceable retrieval (SC-003)

- **Decision**:
  - `createServer(core: WikiCore): McpServer` registers both tools and uses only the `WikiCore`
    interface.
  - `main.ts` calls `createWikiCore()` with no options, connects `StdioServerTransport`, and calls
    `core.close()` on `SIGINT` and `SIGTERM`.
  - The data directory (`GC_DATA_DIR`) and retriever (`GC_RETRIEVER`) come from the core's own
    environment handling (001 T035, T007). 003 adds no configuration.
- **Rationale**: Swapping the retriever is an environment change in the core, so no file in this
  feature changes (SC-003). Tests pass a fake `WikiCore`.

## R8. Coordination with 001 (open items, to merge later)

The plan for 003 was first drafted before 001's contract was final. Status after reading 001's
`contracts/retrieval.md` and `tasks.md`:

| # | Item | Status | Effect on 003 |
|---|------|--------|---------------|
| 1 | Typed errors `no_data`, `incompatible_data`, `invalid_query` | **Resolved in 001** (`WikiCoreError`, T006) | Map by `err instanceof WikiCoreError` |
| 2 | Data dir from an env var | **Resolved in 001** (`GC_DATA_DIR`, T007) | The stdio smoke test sets `GC_DATA_DIR` to an empty temp dir |
| 3 | Export `MAX_QUERY_LENGTH` | **Open, optional.** 001 enforces 500 but does not export it | Without it, the zod schema has no `maxLength`; the core still rejects long queries. If 001 exports it, add `.max(MAX_QUERY_LENGTH)` (one line) |
| 4 | Page paging (`offset`) | **Open, deferred.** 001 truncates at 20,000 with `truncated` | 003 exposes `hasMore` only. Revisit after manual scenario 4 in quickstart |
| 5 | Public fixture-DB helper (e.g. `@gaming-companion/core/testing`) | **Open, optional.** 001's `tests/helpers/fixture-db.ts` is internal | Protocol tests use a fake `WikiCore`. If 001 exports the helper, add one test against the real `FixtureRetriever` |
| 6 | Package location | **Resolved.** 001's plan reserves `apps/mcp` | 003 adds `apps/*` to `pnpm-workspace.yaml` |
| 7 | Root `test` script runs only `packages/core` | **Open.** 001 T003 sets `vitest run --root packages/core` | 003 changes it to run every workspace package. 002 will touch the same line, so resolve the conflict at merge |

The default retriever is `"maintainer"`, and its stub throws `not implemented` until Phase 6 of
001. Until then, the Claude Code setup in quickstart sets `GC_RETRIEVER=fixture`.

## R9. Claude Code registration (SC-001)

- **Decision**: Document one command:

  ```bash
  claude mcp add --scope user -e GC_RETRIEVER=fixture dst-wiki -- \
    pnpm --silent --dir <repo> --filter @gaming-companion/mcp start
  ```

  - `start` runs `tsx src/main.ts`, and `--silent` keeps pnpm's own output off stdout.
  - Drop `-e GC_RETRIEVER=fixture` once the maintainer retriever is implemented.
- **Rationale**:
  - User scope makes the server available in every Claude Code session on the machine.
  - There is no build step during development (001 R10).
- **Alternatives considered**:
  - A committed `.mcp.json`: it only works inside this repo.
  - A published npm `bin`: it needs a release process that is out of scope.

## R10. Tests

- **Decision**:
  - **Protocol tests**: connect the SDK `Client` to `createServer(fakeCore)` through
    `InMemoryTransport.createLinkedPair()`. The fake `WikiCore` returns canned `SearchResponse` and
    `GetPageResult` values, or throws `WikiCoreError`. The tests cover:
    - search, no results and degraded results
    - page found, page truncated and page not found
    - missing data, damaged data and invalid input
    - unexpected errors and the tool descriptions
  - **Stdio smoke test**: spawn `src/main.ts` through `StdioClientTransport`, with `GC_DATA_DIR`
    set to an empty temp dir and `GC_RETRIEVER=fixture`. It checks `tools/list`, and that one
    `search_wiki` call returns the `no_data` error naming `pnpm sync`, which proves the real core is
    wired in. It also checks that the process stays alive after the error.
  - **Network guard**: `apps/mcp/tests/setup.ts` blocks `fetch`, the same way as 001 T004. The
    fixture retriever with no DB never reaches Ollama (FR-007, SC-004).
- **Rationale**: The fake core makes each outcome exact and keeps 003 independent of 001's test
  internals. The stdio test proves that Claude Code can start the process with the real core.
