# @gaming-companion/mcp

`dst-wiki` is a local MCP server for Claude Code. It answers Don't Starve Together questions from
the wiki data synced by `@gaming-companion/core`. It runs over stdio on your machine, calls no LLM
and makes no network requests.

Tools: `search_wiki` (ranked passages) and `get_wiki_page` (a page as plain text, at most 20,000
characters). Names, descriptions, schemas and errors are in
[specs/003-local-wiki-mcp/contracts/mcp-tools.md](../../specs/003-local-wiki-mcp/contracts/mcp-tools.md).

## Prerequisites

- Node 22 LTS, pnpm 11 and Claude Code
- `pnpm install` at the repo root
- Synced wiki data: run `pnpm sync` at the repo root (see `packages/core/README.md`). Without it,
  every tool call returns an error that tells you to run `pnpm sync`.

## Connect to Claude Code

Run from the repo root:

```bash
claude mcp add --scope user dst-wiki -- \
  pnpm --silent --dir "$PWD" --filter @gaming-companion/mcp start
claude mcp list
```

`dst-wiki` should be listed as connected. `--silent` matters: stdout carries protocol messages
only, so pnpm must not print its banner there.

### Allow both tools once

Both tools only read local data. To stop Claude Code from asking on every call, add them to
`permissions.allow` in `~/.claude/settings.json`:

```json
{
  "permissions": {
    "allow": ["mcp__dst-wiki__search_wiki", "mcp__dst-wiki__get_wiki_page"]
  }
}
```

## Retriever

The core reads `GC_DATA_DIR` (where the synced data lives) and `GC_RETRIEVER` (`fixture` or
`maintainer`); this server has no settings of its own.

Until 001 task T047 is done, the core uses the fixture retriever. It drops English stopwords and
returns a passage only when it contains every remaining term, so short queries such as
`craft boards` work best. The maintainer retriever needs a local [Ollama](https://ollama.com) with
the `nomic-embed-text` model; without it, search falls back to keywords and reports
`degraded: true`.

## Test

```bash
pnpm --filter @gaming-companion/mcp test
```

The tests run offline: `fetch` is blocked, and no synced data or Ollama is needed.

## Remove

```bash
claude mcp remove --scope user dst-wiki
```
