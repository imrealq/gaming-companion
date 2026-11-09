# Quickstart: Local Wiki MCP Server

Validation guide for `003-local-wiki-mcp`. Tool shapes are in
[contracts/mcp-tools.md](contracts/mcp-tools.md).

## Prerequisites

- Node 22 LTS, pnpm 11, Claude Code.
- Shared Wiki Core (001) merged up to its US2 checkpoint (`createWikiCore` and the fixture
  retriever).
- Manual scenarios only: a completed `pnpm sync` (see 001's CLI contract).
- Once the maintainer retriever is the core default (004 T004): a local Ollama with
  `nomic-embed-text` for query embeddings. Without it, search runs in degraded (keyword-only) mode.

```bash
pnpm install
```

## 1. Automated tests (offline)

```bash
pnpm --filter @gaming-companion/mcp test
```

**Expected**: the protocol tests pass, covering:

- search, no results and degraded results
- page found, page truncated and page not found
- missing data, damaged data, invalid input and unexpected errors
- the tool descriptions

The stdio smoke test also passes.

To prove SC-004, run the tests with networking disabled (Linux):

```bash
unshare -rn pnpm --filter @gaming-companion/mcp test
```

**Expected**: the same result.

## 2. Inspect the server by hand (optional)

```bash
npx @modelcontextprotocol/inspector \
  pnpm --silent --filter @gaming-companion/mcp start
```

**Expected**:

- Two tools are listed: `search_wiki` and `get_wiki_page`.
- Both tools show `readOnlyHint: true`.
- On synced data, `search_wiki` with `{"query":"deerclops health"}` returns `status: "ok"`, with a
  result titled `Deerclops/DST`.
- With no data, it returns the `no_data` error.

## 3. Connect to Claude Code (SC-001)

Run from the repo root. Then allow both tools as described in `apps/mcp/README.md`, so Claude Code
does not ask on every call.

```bash
claude mcp add --scope user dst-wiki -- \
  pnpm --silent --dir "$PWD" --filter @gaming-companion/mcp start
claude mcp list
```

**Expected**: `dst-wiki` is listed as connected. Time this step against the 5-minute target.

## 4. Manual scenarios in Claude Code

| # | Ask | Expected |
|---|-----|----------|
| 1 | "How do I make boards in Don't Starve Together?" | `search_wiki` is called, and the answer cites the Boards page (`.../wiki/Boards` or `.../wiki/Boards/DST`), naming it "Boards" without `/DST` |
| 2 | "Làm sao để chế tạo ván gỗ trong DST?" | The query sent is English, and the answer is in Vietnamese with source links |
| 3 | A question the wiki does not cover | The answer says the wiki does not cover it |
| 4 | Ask about a long page (for example "Wilson") | `get_wiki_page` returns `hasMore: true`. Note whether Claude can still answer about later sections; this decides research R8 item 4 |
| 5 | Point `GC_DATA_DIR` at an empty dir and ask again | The tool error names `pnpm sync`, and the server keeps running |

> Until 004 T004, the core uses the fixture retriever. It drops English stopwords and returns a
> passage only when it contains every remaining term, so scenarios 1 and 2 may get `no_results` for
> wordy queries. Ranking quality is not a goal here; rerun the scenarios after 004 T004.

## Remove

```bash
claude mcp remove --scope user dst-wiki
```
