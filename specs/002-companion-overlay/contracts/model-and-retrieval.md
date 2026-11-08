# Contract: Model Provider and Shared Wiki Core Dependency

## Model provider (FR-010, FR-013)

```ts
// apps/companion/src/model/provider.ts (shape)
interface ModelProvider {
  /** Builds a tool-capable chat model for the given model name. */
  chatModel(model: string): BaseChatModel; // from @langchain/core
  /** One-token request used to classify the key (research R9). */
  checkKey(model: string, signal: AbortSignal): Promise<"valid" | "invalid" | "no_credit" | "unreachable">;
}

function createOllamaCloudProvider(apiKey: string): ModelProvider;   // ChatOllama, baseUrl https://ollama.com
function createScriptedProvider(script: ScriptedTurn[]): ModelProvider; // tests only
```

The answer loop, evaluation harness and tests depend only on `ModelProvider` and `BaseChatModel`.
Adding OpenRouter later means adding one factory, with no changes to callers. OpenRouter is out of
scope.

`ScriptedTurn` is either an `AIMessage` with `tool_calls`, a plain-text `AIMessage` or a thrown
error (for example a 401, a timeout or a network error). The scripted model records the messages and
bound tools it receives so tests can check them.

## Use of Shared Wiki Core (FR-005)

The app imports only the public API defined in
[001 contracts/retrieval.md](../../001-shared-wiki-core/contracts/retrieval.md), from package
`@gaming-companion/core`.

| App need | 001 API used |
|----------|--------------|
| Open the core | `createWikiCore({ retriever })`. Tests use `retriever: "fixture"`, and the app uses the default (`GC_RETRIEVER`, else `maintainer`). |
| Passage search | `core.retriever.search(query, { k: 5 })` → `SearchResponse`. The app uses `search()` instead of `invoke()` so it gets `degraded` directly. |
| Page read | `core.pages.getPage(title)` → `GetPageResult` (`found` or `not_found` with `suggestions`) |
| Missing data | `WikiCoreError` with `code: "no_data"`. The message already names `pnpm sync`, and the app maps it to `AskResult.kind = "no_wiki_data"`. |
| Damaged data | `WikiCoreError` with `code: "incompatible_data"`, mapped to `no_wiki_data` with the core's message |
| Invalid query from the model | `WikiCoreError` with `code: "invalid_query"`, returned to the model as the tool result so it can fix the query. It is not shown to the player. |
| Degraded search | `SearchResponse.degraded`. It is recorded in the Answer Attempt and is not shown on the card. |

**Gap to raise with 001**: FR-016 requires each evaluation run to record a retrieval version, and the
001 contract does not expose one yet. The proposal is a `readonly version: string` on
`WikiRetriever`, for example `"fixture"` or `"maintainer@<git-sha>"`. Until that exists, the harness
records the `retriever` option name together with the core package's git commit.

## Tools given to the answer model

| Tool | Input | Output to the model |
|------|-------|---------------------|
| `search_wiki` | `{ query: string }` (the description says to write it in the wiki's language, English) | Up to 5 passages as text blocks: `[title › section] excerpt (url)` |
| `get_page` | `{ title: string }` | `content` from `WikiPageView` (the core caps it at 20,000 characters, and the tool trims it further to 6,000), or `not_found` with suggestions |
| `emit_card` | `{ card: ActionCard }` | Ends the loop (see [action-card.md](./action-card.md)) |

The tools add every passage they return to the Answer Attempt's `passagesUsed`. A `get_page` result
counts as one passage with the page title, an empty section and the page `url`.
