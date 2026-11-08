# Data Model: Local Wiki MCP Server

**Feature**: `003-local-wiki-mcp` | **Date**: 2026-11-08

This feature stores no data. Wiki Page, Passage and Search Result are owned by Shared Wiki Core
([001 retrieval contract](../001-shared-wiki-core/contracts/retrieval.md)). The entities below are
the tool responses that this server sends to the host. Their JSON schemas are in
[contracts/mcp-tools.md](contracts/mcp-tools.md).

## Search Tool Response

Returned by `search_wiki` and mapped from the core's `SearchResponse`.

| Field | Type | Rule |
|-------|------|------|
| `status` | `"ok"` \| `"no_results"` | `no_results` when `results` is empty |
| `query` | string | The query as received |
| `degraded` | boolean | Copied from `SearchResponse.degraded` |
| `results` | `SearchHit[]` | Same order as the core, length ≤ `k` |

**SearchHit**, mapped from a core `SearchResult`:

| Field | Type | Source |
|-------|------|--------|
| `rank` | integer ≥ 1 | `metadata.rank` |
| `title` | string | `metadata.title`; valid input for `get_wiki_page` |
| `section` | string | `metadata.section`; `""` for the lead section |
| `excerpt` | string | `excerpt` (≤ 1,200 characters) |
| `url` | string (URL) | `metadata.url` |

`pageId` and `passageId` are not sent to the host. The server does not reorder, filter or rescore
results (Constitution III).

## Page Tool Response

Returned by `get_wiki_page` and mapped from the core's `GetPageResult`. It is a discriminated
union on `status`.

**`status: "found"`**

| Field | Type | Source |
|-------|------|--------|
| `title` | string | `page.title` (canonical) |
| `url` | string (URL) | `page.url` |
| `content` | string | `page.content`, at most 20,000 characters |
| `hasMore` | boolean | `page.truncated` |
| `resolvedFrom` | string \| absent | `page.resolvedFrom`, set when a redirect alias matched |

**`status: "not_found"`**

| Field | Type | Source |
|-------|------|--------|
| `title` | string | The title as requested |
| `suggestions` | string[] | `suggestions` from the core (≤ 5), possibly empty |

## Tool Error

Returned with `isError: true` and one `text` block. It has no structured content.

| Kind | Trigger | Message |
|------|---------|---------|
| No synced data | `WikiCoreError` code `no_data` | Core message, which names `pnpm sync` |
| Damaged or incompatible data | `WikiCoreError` code `incompatible_data` | Core message, which names `pnpm sync --rebuild` |
| Invalid input | `WikiCoreError` code `invalid_query`, or zod schema failure | Core or SDK validation message |
| Unexpected failure | Any other exception | `Internal error while reading the wiki. See server logs.`; details go to stderr |

## Input Validation (zod)

| Tool | Field | Rule |
|------|-------|------|
| `search_wiki` | `query` | string, `trim().min(1).max(MAX_QUERY_LENGTH)` (500, imported from the core) |
| `search_wiki` | `k` | integer, `min(1).max(10)`, default `5` |
| `get_wiki_page` | `title` | string, `trim().min(1)` |

## State

The server is stateless between calls. The core reopens the database when a sync replaces it
(001 research R6), so a running server sees new data on its next call without a restart.
