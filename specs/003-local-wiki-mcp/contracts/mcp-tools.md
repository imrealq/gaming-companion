# Contract: MCP Tools

**Server name**: `dst-wiki` | **Transport**: stdio | **SDK**: `@modelcontextprotocol/sdk` 1.x

Each successful call returns `structuredContent` that matches its `outputSchema`, plus the same
object as JSON in one `text` content block. Errors return `isError: true` with one `text` block.
Field meanings are in [../data-model.md](../data-model.md).

## `search_wiki`

**Description** (sent to the host as written; a test checks each numbered rule):

> Search the Don't Starve Together wiki and return ranked passages.
>
> 1. The wiki is in English. Translate the player's question into a short English query that uses
>    in-game names (for example "how to craft boards"), even if the player wrote in another
>    language.
> 2. Answer only from the returned passages, or from pages read with `get_wiki_page`. If they do
>    not contain the answer, tell the player the wiki does not cover it. Do not fill gaps from
>    memory.
> 3. Cite the `url` of each page you use, and reply in the player's language.
> 4. If `degraded` is true, results come from keyword search only and may miss relevant pages.

**Input schema**

```json
{
  "type": "object",
  "properties": {
    "query": { "type": "string", "minLength": 1 },
    "k": { "type": "integer", "minimum": 1, "maximum": 10, "default": 5 }
  },
  "required": ["query"]
}
```

Queries longer than 500 characters are rejected by the core (`invalid_query`). If 001 exports
`MAX_QUERY_LENGTH`, add it as `maxLength` (research R8 item 3).

**Output schema**

```json
{
  "type": "object",
  "properties": {
    "status": { "enum": ["ok", "no_results"] },
    "query": { "type": "string" },
    "degraded": { "type": "boolean" },
    "results": {
      "type": "array",
      "items": {
        "type": "object",
        "properties": {
          "rank": { "type": "integer", "minimum": 1 },
          "title": { "type": "string" },
          "section": { "type": "string" },
          "excerpt": { "type": "string" },
          "url": { "type": "string" }
        },
        "required": ["rank", "title", "section", "excerpt", "url"]
      }
    }
  },
  "required": ["status", "query", "degraded", "results"]
}
```

**Example**: input `{ "query": "how to craft boards" }`

```json
{
  "status": "ok",
  "query": "how to craft boards",
  "degraded": false,
  "results": [
    {
      "rank": 1,
      "title": "Boards",
      "section": "Crafting",
      "excerpt": "Boards are a Refined item crafted from 4 Logs...",
      "url": "https://dontstarve.wiki.gg/wiki/Boards"
    }
  ]
}
```

## `get_wiki_page`

**Description**:

> Read a Don't Starve Together wiki page by title. Use a `title` from `search_wiki` results.
> Content is plain text, at most 20,000 characters. If `hasMore` is true, the page continues
> beyond that point; use `search_wiki` to find the later sections. If the page is not found,
> `suggestions` lists close titles. The answering rules of `search_wiki` apply.

**Input schema**

```json
{
  "type": "object",
  "properties": {
    "title": { "type": "string", "minLength": 1 }
  },
  "required": ["title"]
}
```

**Output**: one of the two shapes below.

```json
{
  "status": "found",
  "title": "Boards",
  "url": "https://dontstarve.wiki.gg/wiki/Boards",
  "content": "Boards are a Refined item...",
  "hasMore": false,
  "resolvedFrom": "Board"
}
```

```json
{
  "status": "not_found",
  "title": "Bords",
  "suggestions": ["Boards"]
}
```

In the zod output schema, `status` is an enum `["found", "not_found"]`, and the other fields are
optional per shape. This is because the SDK's `outputSchema` takes an object shape. A test
asserts each shape exactly.

## Errors

| Case | Text |
|------|------|
| No synced data | Core message: "No wiki data found. Run \`pnpm sync\` first." |
| Damaged or incompatible data | Core message ending "Run \`pnpm sync --rebuild\`." |
| Empty query or title, `k` out of range | zod or SDK validation message |
| Query over 500 characters | Core `invalid_query` message |
| Unexpected | `Internal error while reading the wiki. See server logs.` |

The core messages come from 001 (`WikiCoreError`) and are not repeated in this feature's code.
