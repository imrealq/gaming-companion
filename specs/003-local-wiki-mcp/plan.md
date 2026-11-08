# Implementation Plan: Local Wiki MCP Server

**Branch**: `feat/local-wiki-mcp` | **Date**: 2026-11-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/003-local-wiki-mcp/spec.md`

## Summary

A local stdio MCP server, `dst-wiki`, that Claude Code starts on the player's machine. It exposes
two tools: `search_wiki` (backed by `core.retriever.search`) and `get_wiki_page` (backed by
`core.pages.getPage`), as defined in 001's
[retrieval contract](../001-shared-wiki-core/contracts/retrieval.md). The server maps core results to typed tool responses, keeps them within
a size limit, and tells the host through the tool description to query in English and answer only
from wiki content. It calls no LLM, has no own storage, and depends only on the core package's
public contracts, so swapping the retriever changes nothing here.

## Technical Context

**Language/Version**: TypeScript 6.0, Node 22 LTS (22.23.1), run through `tsx` (no build step)

**Primary Dependencies**: `@modelcontextprotocol/sdk` 1.x (1.32.2), `zod` 4, `@gaming-companion/core`
(workspace package from 001)

**Storage**: N/A in this feature. It reads the core's SQLite file through the core contracts.

**Testing**: `vitest`; SDK `Client` over `InMemoryTransport` against a fake `WikiCore`; one stdio
smoke test against the real core (fixture retriever, empty `GC_DATA_DIR`); `fetch` blocked in setup

**Target Platform**: Linux, macOS and Windows desktops running Claude Code (stdio)

**Project Type**: Single-purpose CLI process (MCP stdio server) as the workspace app `apps/mcp`

**Performance Goals**: Tool latency is the core's search latency plus less than 50 ms of mapping
(the core targets 95% of searches under 2 s, 001 SC-001)

**Constraints**: No network or LLM calls; nothing written to stdout except protocol messages;
`get_wiki_page` returns at most 20,000 characters (core truncation, exposed as `hasMore`);
`search_wiki` returns at most 10 results

**Scale/Scope**: One host, one transport, one game, two tools, one local user

All unknowns are resolved in [research.md](research.md). Open coordination items with 001
(optional `MAX_QUERY_LENGTH` export, deferred page paging, optional fixture-DB helper, root `test`
script) are tracked in research R8 and do not block this plan.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|-----------|-------|--------|
| I. Shared core, separate surfaces | Server imports only the core package; no import from the companion app (FR-006); no LLM call or API key (FR-005) | Pass |
| II. Local-first retrieval | Uses the core's local SQLite through contracts; no own index or database | Pass |
| III. Maintainer-authored ranking | Server never reorders, filters or scores results; truncation is done by the core (research R6) | Pass |
| IV. Measured quality | MCP answers are written by the host and not evaluated (constitution); retrieval evaluation stays in 001 | Pass (N/A) |
| V. Replaceable boundaries | One seam: `createServer(core)`, needed by tests and by the planned retriever swap (SC-003). No transport abstraction, because only stdio is planned; no own config, because the core reads `GC_DATA_DIR` / `GC_RETRIEVER` | Pass |
| VI. Minimal LangChain runtime | No direct LangChain dependency; LangChain types arrive through the core | Pass |
| VII. Deterministic offline tests | In-memory protocol tests on a fake core; stdio test on fixture retriever with no DB; fetch guard; no Ollama | Pass |
| Development workflow | Starts after 001's contracts and fixture retriever are merged | Gate on 001 |

**Post-design re-check (after Phase 1)**: no change. The contracts add no options, layers or
dependencies beyond the table above.

## Project Structure

### Documentation (this feature)

```text
specs/003-local-wiki-mcp/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── mcp-tools.md     # Phase 1: tool names, descriptions, schemas, errors
└── tasks.md             # Phase 2 (/speckit-tasks, not created here)
```

### Source Code (repository root)

```text
pnpm-workspace.yaml            # add "apps/*" next to 001's "packages/*"
package.json                   # root test script also runs apps/mcp (research R8 item 7)
packages/core/                 # From 001; not changed by this feature
apps/mcp/
├── package.json               # @gaming-companion/mcp; scripts: start, test
├── vitest.config.ts           # setupFiles: tests/setup.ts
├── README.md                  # Claude Code setup (SC-001)
├── src/
│   ├── main.ts                # createWikiCore() + StdioServerTransport + close on signal
│   ├── server.ts              # createServer(core): registers both tools
│   ├── tool-result.ts         # ok / error result helpers, WikiCoreError mapping
│   ├── search-wiki.ts         # schemas, description, SearchResponse → Search Tool Response
│   └── get-wiki-page.ts       # schemas, description, GetPageResult → Page Tool Response
└── tests/
    ├── setup.ts               # blocks fetch
    ├── fake-core.ts           # WikiCore test double
    ├── search-wiki.test.ts    # protocol tests over InMemoryTransport
    ├── get-wiki-page.test.ts  # protocol tests over InMemoryTransport
    ├── errors.test.ts         # no_data, incompatible_data, invalid input, unexpected
    └── stdio.test.ts          # spawn main.ts, tools/list + no_data call
```

**Structure Decision**: One new workspace app, `apps/mcp`, matching the location 001's plan
reserves. `tool-result.ts` exists because both tools share the same error mapping and result
shape.

## Dependencies and Sequencing

1. 001 merged up to its US2 checkpoint (T036): `createWikiCore`, `WikiCoreError`, fixture
   retriever, public API.
2. Research R8 open items do not block. Each has a fallback, and each needs at most a one-line
   change in 003 if 001 adds the export.
3. Create the branch `feat/local-wiki-mcp` from `main` in `.worktree/feat/local-wiki-mcp`.
   This feature may run concurrently with 002.

## Complexity Tracking

No violations.
