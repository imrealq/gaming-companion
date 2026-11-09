---
description: "Task list for the Companion Overlay App"
---

# Tasks: Companion Overlay App

**Input**: Design documents from `specs/002-companion-overlay/`

**Prerequisites**: [plan.md](./plan.md), [spec.md](./spec.md), [research.md](./research.md),
[data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: Included. Every story in the spec has an "Independent Test", and Constitution VII requires
offline tests. Write each story's tests first and make sure they fail before implementing.

**Hard prerequisite**: The 001 contract (`@gaming-companion/core`: `createWikiCore`,
`WikiRetriever`, `PageReader`, `WikiCoreError`, as in
[001 contracts/retrieval.md](../001-shared-wiki-core/contracts/retrieval.md)) and its `fixture`
implementation must be merged to `main` before T001. Do this work in its own worktree,
`.worktree/feat/companion-overlay`, on branch `feat/companion-overlay` (AGENTS.md).

**Paths**: All app paths are relative to `apps/companion/` unless they start at the repo root.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependency on unfinished tasks)
- **[Story]**: US1–US5 from spec.md

**Order note**: US1, US2 and US3 are all P1. They are done in the order US2 → US3 → US1
(plan.md, Delivery Order), because the overlay (US1) shows cards from US2 and needs a working key
from US3. Story labels keep the spec's numbering.

---

## Phase 1: Setup

**Purpose**: Workspace package, tooling and the two spikes that gate later design choices

- [X] T001 Confirm that the repo-root `pnpm-workspace.yaml` (from 001) already lists `apps/*` and that the root `test` script is `pnpm -r --if-present test`. Change neither file
- [X] T002 Create `apps/companion/package.json`: `"name": "@gaming-companion/companion"`, `"private": true`, `"type": "module"`, `"main": "dist/main.cjs"`; dependencies `@gaming-companion/core` (`workspace:*`), `@langchain/core`, `@langchain/ollama`, `zod`; devDependencies `electron`, `electron-builder`, `@electron/rebuild`, `esbuild`, `vitest`, `happy-dom`, `tsx`, `openevals`; scripts `build`, `start` (`pnpm build && electron --ozone-platform=x11 .`), `dist`, `test` (`vitest run`), `eval` (`tsx eval/cli.ts`), `spike:tools` (`tsx spikes/tool-calls.ts`), `postinstall` (`electron-rebuild -f -w better-sqlite3`, or whichever SQLite driver the core uses)
- [X] T003 [P] Create `apps/companion/tsconfig.json`, extending the repo-root `tsconfig.json`, with `lib: ["ES2023", "DOM"]` and `include: ["src", "eval", "spikes", "tests"]`
- [X] T004 [P] Create `apps/companion/vitest.config.ts` (environment `node`, with `happy-dom` for `tests/renderer/**`, and `setupFiles: ["tests/setup.ts"]`). Create `tests/setup.ts`, which replaces `globalThis.fetch` with a function that throws `"network disabled in tests"` (Constitution VII)
- [X] T005 [P] In the repo-root `eslint.config.ts`, add `no-restricted-imports` rules: `openevals`, `@langchain/classic` and `@langchain/community` are allowed only under `apps/companion/eval/**`, and `electron` is forbidden under `apps/companion/src/answer/**` and `apps/companion/src/model/**` (plan, Constitution VI)
- [X] T006 [P] Create `apps/companion/build.mjs`: esbuild bundles `src/main/index.ts` → `dist/main.cjs` (platform node, `electron` and the core's native module external), `src/preload/bridge.ts` → `dist/preload.cjs`, and `src/renderer/main.ts` → `dist/renderer.js` (platform browser). It copies `src/renderer/index.html`, `src/renderer/styles.css` and `prompts/` into `dist/`
- [X] T007 [P] Add `apps/companion/dist/` and `apps/companion/release/` to the repo-root `.gitignore`
- [X] T008 Spike S2: write `spikes/tool-calls.ts`. It builds `ChatOllama({ model, baseUrl: "https://ollama.com", headers: { Authorization: \`Bearer ${process.env.OLLAMA_API_KEY}\` } })` for `gpt-oss:120b` and `deepseek-v3.1:671b`, binds one `emit_card`-shaped tool, calls it 10 times with a fixed DST question, and prints how many calls returned parsed `tool_calls`. It also calls once with key `"invalid"` and prints the HTTP status. Run it and record the models, counts and status in `specs/002-companion-overlay/research.md` R3. Also confirm that `deepseek-v3.1:671b` exists on Ollama Cloud; if it does not, pick another general-purpose (not coding) model as the judge. If a default model gets fewer than 9 of 10, choose another and update R3 and `data-model.md` (Model Configuration defaults)
- [X] T009 Spike S1: write `spikes/overlay-window.cjs`, a throwaway Electron script with the window options from research R2 (frameless, transparent, `alwaysOnTop` at level `"screen-saver"`, `skipTaskbar`, `setIgnoreMouseEvents(true, { forward: true })` outside a 300×200 test box) and `globalShortcut` on `CommandOrControl+Shift+Space`. Run it with `electron --ozone-platform=x11` over DST in borderless mode, check the four behaviors listed in research R2, and record the results in `specs/002-companion-overlay/research.md` R2

**Checkpoint**: If S1 or S2 changes a decision, update research.md and plan.md before Phase 2.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Shared types, model seam, card schema, prompt, error mapping and the bare Electron shell that every story builds on

**⚠️ CRITICAL**: No user story work starts until this phase is complete

### Tests for Foundational

- [X] T010 [P] Write `tests/card-schema.test.ts` for `contracts/action-card.md`. Valid craft, mob and generic cards parse. The test also checks these rules: craft `"qty is a positive integer"`, `"steps has 1 to 4 short entries"`, `station: string | null`; mob `"tactics has 1 to 3 entries"`, `health`/`damage` nullable short texts of at most 60 characters (`"75 (player) / 150 (mobs)"` parses); generic `"points has 1 to 3 entries"` and required `notFound: boolean`. Blank strings are rejected. Type coercion: `" Craft "` → `craft`, `"craftcard"` → `craft`, `"weapon"` stays invalid
- [X] T011 [P] Write `tests/scripted-model.test.ts`. A scripted provider returns scripted `AIMessage`s in order, including `tool_calls`. It throws scripted errors, records the received messages and the names of bound tools, and throws `"script exhausted"` when the script runs out
- [X] T012 [P] Write `tests/provider-errors.test.ts` for `classifyProviderError(err)`: HTTP 401 → `auth`; 402, or 403/429 with a body mentioning credit, quota or billing → `no_credit`; `AbortError` from the timeout → `timeout`; `AbortError` from a newer request → `cancelled`; `TypeError: fetch failed` or `ECONNREFUSED`/`ENOTFOUND` → `network`; anything else → `network`. The returned `message` never contains the API key, even when the error text includes `Bearer <key>`
- [X] T013 [P] Write `tests/log.test.ts`. `createLogger().error(msg, detail)` writes to the given sink with any `Bearer …` token and any value of `OLLAMA_API_KEY` replaced by `[redacted]`

### Implementation for Foundational

- [X] T014 [P] Create `src/answer/card-schema.ts` exactly as in `contracts/action-card.md`: the `ActionCard` discriminated union, exported types `ActionCard`, `CraftCard`, `MobCard` and `GenericCard`, `coerceCardType(input)`, `parseCard(input): { ok: true, card } | { ok: false, error: string }`, `EMIT_CARD_PARAMS = z.object({ card: ActionCard })`, and `fallbackCard(lang: "vi" | "en"): GenericCard` (a `notFound: false` card that says a valid answer could not be produced). This makes T010 pass
- [X] T015 [P] Create `src/answer/types.ts`: `Passage` (`title`, `section`, `excerpt`, `url`), `AnswerErrorKind = "timeout" | "network" | "auth" | "no_credit" | "no_wiki_data" | "cancelled"`, `AnswerOutcome = "card" | "card_after_retry" | "fallback" | "error"`, and `AnswerAttempt` with the fields from data-model.md (`requestId`, `question`, `passagesUsed`, `toolRounds` (at most 4), `card`, `outcome`, `error?`, `durationMs`, plus `degraded: boolean`)
- [X] T016 [P] Create `src/model/provider.ts` with the `ModelProvider` interface from `contracts/model-and-retrieval.md` (`chatModel(model): BaseChatModel`, `checkKey(model, signal)`), and `src/model/scripted.ts` with `createScriptedProvider(script: ScriptedTurn[])`. `ScriptedTurn` is `AIMessage | Error`. The model is a `BaseChatModel` subclass with `bindTools` that records the bound tool names. `checkKey` returns a scripted value. This makes T011 pass
- [X] T017 [P] Create `src/model/errors.ts` with `classifyProviderError(err, { timedOut: boolean })` → `{ kind: AnswerErrorKind, message: string }`. The messages are short and user-facing, with no key and no raw response body. This makes T012 pass
- [X] T018 [P] Create `src/log.ts`, a `createLogger({ sink })` with `error()` and `info()` that redacts as T013 describes. The default sink is a file at `<userData>/logs/companion.log`, passed in by main. This makes T013 pass
- [X] T019 [P] Create `prompts/system.v1.txt`, adapted from the reference prompt (`4fun-gaming-companion/packages/core/src/agent/prompts/system.txt`) with these rules: always use `search_wiki`/`get_page` and never use memory; write `search_wiki` queries in English, the wiki's language (R6); write all card text in the question's language; finish only by calling `emit_card` once; use `"craft"`, `"mob"` or `"generic"`; reduce craft ingredients to raw materials when the wiki gives sub-recipes; use `null` for any number the wiki does not give and never guess; when sources conflict, do not merge them into a new fact; when the wiki has no answer, emit a generic card with `notFound: true`; a `/DST` suffix in a page title is the wiki's naming for the DST version, so never write it on a card (`Deerclops/DST` → `Deerclops`); write mob health and damage as short texts that keep conditions, for example `75 (player) / 150 (mobs)`. The first line is `# version: v1`
- [X] T020 [P] Create `src/answer/prompt.ts`: `loadPrompt(path): { text, version }`, which reads the `# version:` line and fails if it is missing
- [X] T021 [P] Create `tests/helpers/fake-core.ts`. `createTestCore(options)` builds a real core with `createFixtureDb()` and `FakeEmbedder` from `@gaming-companion/core/testing` and `createWikiCore({ dataDir, retriever: "fixture", embedder })`. Its fixture pages include `Deerclops/DST`, so prompt and card tests see a `/DST` title. A thin wrapper around `retriever` and `pages` lets options make the next call throw `WikiCoreError("no_data", "No wiki data found. Run \`pnpm sync\` first.")`, `"incompatible_data"` or `"invalid_query"`, or return `degraded: true`
- [X] T022 Create `src/shared/ipc-types.ts` with `KeyState`, `AskResult`, the `AppState` response and the `window.companion` API type, all copied from `contracts/ipc.md`
- [X] T023 Create the bare Electron shell. `src/main/window.ts` has `createOverlayWindow()` with the options from research R2 and preload `dist/preload.cjs`. `src/preload/bridge.ts` exposes the `window.companion` API from T022 through `contextBridge`, with only the channels in `contracts/ipc.md`. `src/main/index.ts` waits for `app.whenReady()`, calls `createWikiCore()`, creates the window and the logger, and quits on `window-all-closed`. `src/renderer/index.html` and `src/renderer/styles.css` provide an empty root and a transparent background. Depends on T006 and T022

**Checkpoint**: `pnpm --filter @gaming-companion/companion test` passes, and `pnpm --filter @gaming-companion/companion start` opens an invisible overlay window without errors.

---

## Phase 3: User Story 2 - Receive Wiki-Based Action Cards (Priority: P1)

**Goal**: A question goes through the answer loop and comes back as a validated craft, mob or generic card in the question's language, with one retry, a fallback and not-found handling.

**Independent Test**: With the scripted provider and the fake core from T021, `ask()` returns each card type, the retry path, the fallback, `notFound: true`, and the right error kinds. No network is used.

### Tests for User Story 2

- [X] T024 [P] [US2] Write `tests/tools.test.ts`. `search_wiki` calls `retriever.search(query, { k: 5 })` and formats each result as `[title › section] excerpt (url)`. `get_page` returns `content` trimmed to 6,000 characters, or `not_found` with suggestions. Both add passages to a shared collector, without duplicates (by `url` + `section`). `invalid_query` comes back as tool text and does not throw. `no_data`/`incompatible_data` are re-thrown. `degraded` is recorded. The `search_wiki` description contains "English"
- [X] T025 [P] [US2] Write `tests/answer-loop.test.ts` with scripted turns for each spec scenario. US2-1: `search_wiki` → `get_page` → a valid craft `emit_card` gives `outcome: "card"`, with `rawMaterials` passed through unchanged. US2-2: a mob card with `health: null` stays `null`. US2-3: a generic card. US2-5: an invalid card, then a valid one, gives `card_after_retry`, and the second request contains the zod error as a tool message. Two invalid cards give `fallback`. A plain-text reply gives `fallback`. US2-6: a generic card with `notFound: true` passes through. Edge cases: 4 `search_wiki` rounds, then the last call binds only `emit_card`. An aborted signal stops the loop with `cancelled`. `passagesUsed` lists everything the tools returned, and the system message is the loaded prompt
- [X] T026 [P] [US2] Write `tests/ask-service.test.ts` with fake timers. A request still running at 40,000 ms resolves to `{ status: "error", kind: "timeout", retryable: true }`. A second `ask` aborts the first, and the first resolves `{ status: "stale" }`. `WikiCoreError("no_data")` gives `kind: "no_wiki_data"`, and the message contains `pnpm sync`. A scripted 401 gives `auth`, and a 402 gives `no_credit`. A network error gives `network` with `retryable: true`. A successful result has `usedFallback` set from the outcome
- [X] T027 [P] [US2] Write `tests/renderer/cards.test.ts` (happy-dom). `renderCard(card, lang)` shows: for craft, the item, station (or "chưa rõ"/"unknown" when `null`), direct ingredients with quantities, raw materials with quantities and sources, and numbered steps; for mob, the name, health and damage as given (or unknown), tactics and drops; for generic, the title and points. `notFound: true` adds the class `card--not-found`. Every card has a dismiss and a pin button. All model text is inserted with `textContent`, never `innerHTML`

### Implementation for User Story 2

- [X] T028 [P] [US2] Create `src/answer/tools.ts` with `createWikiTools(core: Pick<WikiCore, "retriever" | "pages">, collector)`, which returns LangChain `tool()` objects `search_wiki` (`{ query: string }`) and `get_page` (`{ title: string }`), plus `emit_card` built from `EMIT_CARD_PARAMS`. It behaves as `contracts/model-and-retrieval.md` (Tools) describes. This makes T024 pass
- [X] T029 [US2] Create `src/answer/answer-loop.ts` with `runAnswerLoop({ model: BaseChatModel, core, prompt, question, signal }): Promise<Omit<AnswerAttempt, "requestId" | "durationMs">>`. The loop follows research R4: `MAX_TOOL_ROUNDS = 4`, one retry after an invalid card, `fallbackCard(lang)` with `lang` taken from the question (Vietnamese diacritics → `vi`, else `en`), and a final call that binds only `emit_card` when the budget runs out. `signal` is passed to every `invoke`. Depends on T014, T028. This makes T025 pass
- [X] T030 [US2] Create `src/answer/ask-service.ts` with `createAskService({ provider, answerModel, core, prompt, logger, timeoutMs = 40_000 })` and `ask(requestId, question): Promise<AskResult>` and `cancel(requestId)`. It keeps one `AbortController` per request as research R8 describes, aborts the previous request when a new one arrives, and returns `stale` for replaced ids. Errors are mapped through `classifyProviderError`, and `WikiCoreError` `no_data`/`incompatible_data` become `no_wiki_data` with the core's message. Errors are logged without question text or passages. The first `degraded: true` search result in a session is logged once at `info` level, without the query. Depends on T017, T029. This makes T026 pass
- [X] T031 [P] [US2] Create `src/model/ollama-cloud.ts` with `createOllamaCloudProvider(apiKey)`. `chatModel(model)` returns `new ChatOllama({ model, baseUrl: "https://ollama.com", headers: { Authorization: \`Bearer ${apiKey}\` } })`. `checkKey` stays a stub that throws `"not implemented"` until T038
- [X] T032 [P] [US2] Create `src/renderer/cards.ts` with `renderCard(card, lang): HTMLElement`, behaving as T027 describes, and add the card styles to `src/renderer/styles.css`. This makes T027 pass
- [X] T033 [US2] In `src/main/ipc.ts`, register `question:ask` and `question:cancel` and connect them to the ask service. In `src/main/index.ts`, build the ask service from the settings' answer model and the loaded prompt. Add a development switch: when `GC_SCRIPTED_MODEL=<path to JSON list of turns>` is set, use `createScriptedProvider` instead of Ollama Cloud, so US1 can be checked without a key (spec US1 Independent Test). Depends on T030, T031

**Checkpoint**: T024–T027 pass. A temporary renderer call to `window.companion.ask(...)`, with `GC_SCRIPTED_MODEL` set, renders a card.

---

## Phase 4: User Story 3 - Configure Ollama Cloud (Priority: P1)

**Goal**: On first launch the player sees the disclosure and enters a key. The key is checked, stored encrypted and reused on later launches. Invalid, out-of-credit and unreachable states are explained.

**Independent Test**: With an in-memory secret store and a scripted `checkKey`, saving a valid key gives `valid` and survives a reload. An invalid key, no credit, unreachable and a `basic_text` backend each give the matching state and message.

### Tests for User Story 3

- [X] T034 [P] [US3] Write `tests/settings.test.ts` with a temporary directory and a fake `SecretStore`. `saveKey` writes `apiKeyCiphertext` (base64) to `settings.json` with mode `0600` and never writes the plaintext. Loading again decrypts it. `isAvailable() === false` or `backend() === "basic_text"` gives `no_keyring`, and nothing is written. `OLLAMA_API_KEY` in the environment is used and never written to disk. `GC_ANSWER_MODEL` and `GC_JUDGE_MODEL` override the stored models. The defaults come from data-model.md (`gpt-oss:120b`, `deepseek-v3.1:671b`, hotkey `CommandOrControl+Shift+Space`, or the values chosen in T008). Empty model names are rejected. `publicState()` contains `hasKey` but never the key
- [X] T035 [P] [US3] Write `tests/key-check.test.ts` for `createOllamaCloudProvider(key).checkKey(model, signal)` with an injected `fetch`. A 200 gives `valid`. A 401 gives `invalid`. A 402, or a 403/429 with a credit or quota body, gives `no_credit`. A thrown `TypeError` gives `unreachable`. The request is a one-token chat to `https://ollama.com/api/chat` with header `Authorization: Bearer <key>`
- [X] T036 [P] [US3] Write `tests/renderer/setup.test.ts` (happy-dom). With `keyState: "missing"`, the setup screen shows a disclosure that questions and wiki excerpts are sent to Ollama Cloud (FR-012), a password input and a save button. While saving, it shows "checking". Each state `invalid`, `no_credit`, `unreachable` and `no_keyring` shows its own message, and the first three offer retry and replace actions

### Implementation for User Story 3

- [X] T037 [P] [US3] Create `src/main/secret-store.ts`, with the `SecretStore` interface (`isAvailable()`, `backend()`, `encrypt(text): Buffer`, `decrypt(buf): string`) and `electronSecretStore` wrapping `safeStorage` (`getSelectedStorageBackend()` on Linux). Create `src/main/settings.ts`, with `createSettings({ dir, secretStore, env })` → `load()`, `saveKey(key)`, `acceptDisclosure()`, `publicState()`, `apiKey()`, `answerModel()`, `judgeModel()` and `hotkey()`, following data-model.md (Model Configuration). This makes T034 pass
- [X] T038 [US3] Implement `checkKey` in `src/model/ollama-cloud.ts` as T035 describes, with `fetch` injectable through an optional second argument. This makes T035 pass
- [X] T039 [P] [US3] Create `src/renderer/setup.ts` with `renderSetup(state, actions)`, behaving as T036 describes. This makes T036 pass
- [X] T040 [US3] In `src/main/ipc.ts`, register `app:state`, `settings:saveKey` (save, then `checkKey(answerModel)`, then return `{ keyState, message }`) and `settings:acceptDisclosure`. Rebuild the ask service after a key becomes `valid`. Show the setup screen in `src/renderer/main.ts` until `keyState === "valid"` and the disclosure is accepted, and while the key is missing the overlay window opens shown at startup. Map an `auth` or `no_credit` `AskResult` to the setup screen with retry and replace actions (US3-3). Depends on T033, T037, T038, T039

**Checkpoint**: Quickstart section 3, steps 1, 2 and 7, passes by hand.

---

## Phase 5: User Story 1 - Ask from an In-Game Overlay (Priority: P1)

**Goal**: A global hotkey opens the question box over the game. The processing state shows at once, and cards can be pinned while the game keeps input. Esc, the hotkey and dismiss hide the overlay.

**Independent Test**: Run `GC_SCRIPTED_MODEL=tests/fixtures/scripted-craft.json pnpm --filter @gaming-companion/companion start` and go through quickstart section 3, steps 3–5 and 8. The renderer state tests pass offline.

### Tests for User Story 1

- [X] T041 [P] [US1] Write `tests/renderer/state.test.ts` (happy-dom, with a fake `window.companion`). `overlay:shown` shows the question box and focuses it (US1-1). Esc in the input state sends `overlay:hide` (US1-2). Submitting moves to `processing` before `ask` is called (spy order, SC-002, US1-3). `ok` shows the card, `error` shows the message and a retry button that re-sends the same question, and `stale` is ignored. Submitting again while processing calls `ask` with a new requestId. Pin sends `overlay:pin` with the card's bounding rect (US1-4). Dismiss sends `overlay:hide` (US1-5). `no_wiki_data` shows the sync command from the message
- [X] T042 [P] [US1] Write `tests/hotkey.test.ts` with an injected fake `globalShortcut`. `registerToggleHotkey("CommandOrControl+Shift+Space", onToggle)` returns `{ ok: true }` and calls `onToggle` on trigger. When `register` returns `false`, it returns `{ ok: false, message }` that names the accelerator and says to change `hotkey` in `settings.json`. Unregistering removes it
- [X] T043 [P] [US1] Create `tests/fixtures/scripted-craft.json`: a scripted turn list (`search_wiki` "spear", `get_page` "Spear", then a valid Vietnamese craft `emit_card` for Spear) for the dev switch from T033

### Implementation for User Story 1

- [X] T044 [P] [US1] Create `src/main/hotkey.ts` with `registerToggleHotkey(accelerator, onToggle, shortcut = globalShortcut)`, behaving as T042 describes. This makes T042 pass
- [X] T045 [US1] Add `showOverlay`, `hideOverlay`, `pinOverlay(rect)` and `unpinOverlay` to `src/main/window.ts`. Show calls `setIgnoreMouseEvents(false)`, `show()`, `focus()` and sends `overlay:shown`. Hide calls `blur()`, `hide()` and `setIgnoreMouseEvents(true, { forward: true })`, so focus returns to the game. Pin keeps the window shown and turns click-through on everywhere except `rect`: the renderer reports `mouseenter`/`mouseleave` on the card, and main toggles `setIgnoreMouseEvents` from those events (FR-003)
- [X] T046 [US1] In `src/main/ipc.ts` and `src/main/index.ts`, register `overlay:hide`, `overlay:pin` and `overlay:unpin`. Register the hotkey from `settings.hotkey()`: while hidden it shows the overlay, and while shown it sends `overlay:toggleHide`. If registration fails, the app stays open, the overlay is shown and `app:state.hotkeyError` holds the message. Depends on T044, T045
- [X] T047 [US1] Create `src/renderer/main.ts`, the state machine from data-model.md: `hidden → input → processing → showing → pinned`, with error and retry. It renders the setup screen from T039 or the overlay, the question box, the processing indicator, cards from T032 and the hotkey error banner. It generates requestIds, ignores `stale`, and listens for `overlay:shown`, `overlay:toggleHide` and Esc. Depends on T032, T040, T046. This makes T041 pass
- [X] T048 [US1] Run quickstart section 3, steps 3–5, 8 and 9, with `GC_SCRIPTED_MODEL=tests/fixtures/scripted-craft.json` over DST in borderless mode, then repeat steps 3–5 with a real key (SC-001: 5 questions in a row without alt-tab). Record the results and any compositor issues in `specs/002-companion-overlay/research.md` R2

**Checkpoint**: All P1 stories work, which is the MVP.

---

## Phase 6: User Story 4 - Evaluate Answer Quality (Priority: P2)

**Goal**: A separate command scores groundedness on answerable questions and not-found handling on unanswerable ones, saves the run and compares two runs.

**Independent Test**: `tests/eval/harness.test.ts` runs the harness with the scripted provider, a fake judge and the fake core, and checks totals, the saved file, the judge-equals-answer refusal and compare output. No network is used.

### Tests for User Story 4

- [X] T049 [P] [US4] Write `tests/eval/harness.test.ts` for `contracts/evaluation-cli.md`. `runEval` with 3 answerable questions and 2 unanswerable ones gives the right `validCardRate`, `groundedRate` (answerable only), `notFoundCorrect` (`card.type === "generic" && card.notFound`, no judge call) and `typeMatchRate`. The fake judge receives `passagesUsed` as context and the card JSON as output. `judgeModel === answerModel` throws before any model call (FR-017). The saved JSON has `answerModel`, `judgeModel`, `promptVersion`, `retrievalVersion`, `results[]` and `totals` (FR-016), including `durationMs` p50 and p95. `compare(a, b)` lists the questions whose `grounded`, `notFoundCorrect`, `validWithoutFallback` or `typeMatches` changed, plus the total changes, and flags differing `answerModel`, `promptVersion` or `retrievalVersion`

### Implementation for User Story 4

- [X] T050 [P] [US4] Create `eval/questions.json` with at least 10 answerable DST questions (craft, mob and generic, at least half in Vietnamese, for example "Làm Spear cần gì?", "Deerclops bao nhiêu máu?" and "How do I make a Log Suit?") and at least 5 unanswerable ones (for example a mechanic that does not exist in DST, or another game's item). Each entry has the fields from data-model.md: `id`, `question`, `expectedType`, `answerable` and optional `notes` (SC-004)
- [X] T051 [P] [US4] Create `eval/judge.ts` with `createGroundednessJudge(model: BaseChatModel)`, using `createLLMAsJudge` from `openevals` with its RAG groundedness prompt. It returns `{ grounded: boolean, reason: string }`. Also define a `Judge` type that the fake judge implements
- [X] T052 [US4] Create `eval/harness.ts` with `runEval({ provider, answerModel, judgeModel, judge, core, prompt, questions, retrievalVersion, outDir })` and `compare(a, b)`, behaving as T049 describes. It reuses `runAnswerLoop` from T029 and writes `<outDir>/<ISO timestamp>-<answerModel>.json`, with `:` and `/` in the model name replaced by `-`. Depends on T029, T051. This makes T049 pass
- [X] T053 [US4] Create `eval/cli.ts` with `eval run [--questions <path>] [--only <id,...>]` and `eval compare <a> <b>`. It reads `OLLAMA_API_KEY`, `GC_ANSWER_MODEL` and `GC_JUDGE_MODEL`, exits with code 2 when the key is missing, the models are equal or the core throws `no_data`, and prints totals and failed questions. `retrievalVersion` is `core.retriever.version`. Depends on T052
- T054 moved to [004-hybrid-retrieval/tasks.md](../004-hybrid-retrieval/tasks.md) as T007: a baseline taken with the `fixture` retriever would not be a useful reference (research R2, T048 result).

**Checkpoint**: The evaluation runs offline in tests and online on demand. The baseline for future prompt and model changes (Constitution IV) is 004 T007.

---

## Phase 7: User Story 5 - Follow Up from a Card (Priority: P3)

**Goal**: A card offers up to 2 follow-up questions from its own content, and selecting one submits it.

**Independent Test**: `tests/follow-ups.test.ts` and the follow-up cases in `tests/renderer/state.test.ts` pass with fixture cards.

### Tests for User Story 5

- [X] T055 [P] [US5] Write `tests/follow-ups.test.ts`. A craft card gives "Kiếm {rawMaterial} ở đâu?" (vi) or "Where do I find {rawMaterial}?" (en) for the first 2 distinct raw materials. A mob card gives "{drop} dùng để làm gì?" or "What is {drop} used for?" for the first 2 distinct drops. A generic card gives `[]`. There are never more than 2
- [X] T056 [P] [US5] Add cases to `tests/renderer/state.test.ts`. Follow-up buttons render under the card from `AskResult.followUps`. Clicking one submits its text as a new question with a new requestId (US5-2). A not-found card renders no follow-ups

### Implementation for User Story 5

- [X] T057 [P] [US5] Create `src/answer/follow-ups.ts` with `suggestFollowUps(card, lang)`, behaving as T055 describes. This makes T055 pass
- [X] T058 [US5] Fill `followUps` from `suggestFollowUps` in `src/answer/ask-service.ts`, using the question's language. Render the follow-up buttons in `src/renderer/cards.ts` and connect the click to submit in `src/renderer/main.ts`. Depends on T057. This makes T056 pass

---

## Phase 8: Polish & Cross-Cutting Concerns

- [X] T059 [P] Write `tests/no-secrets.test.ts`. Run one scripted ask that ends in a 401 and one key save, with a logger sink, a fake IPC recorder and a known key `sk-test-123`. That string does not appear in log lines, any IPC response or `AskResult.message` (FR-011)
- [X] T060 [P] Add `electron-builder` config to `apps/companion/package.json`: `appId`, an AppImage target, `files: ["dist/**", "package.json"]`, `asarUnpack: ["**/*.node", "**/node_modules/sqlite-vec*/**"]` (sqlite-vec ships its extension as a `.so` file that SQLite cannot load from inside asar), and the core's native modules in `files`. Check that the AppImage loads the extension (`vec_version()` succeeds). Run `pnpm --filter @gaming-companion/companion dist` and start the AppImage once
- [X] T061 [P] Write `apps/companion/README.md`: start, the `GC_SCRIPTED_MODEL` dev switch, key setup, `settings.json` fields, eval commands, and the XWayland and exclusive-fullscreen limits. Link to quickstart.md instead of repeating it
- [X] T062 Check that `core.retriever.version` from the merged 001 core appears as `retrievalVersion` in a saved evaluation run
- [X] T063 Run `unshare -rn pnpm --filter @gaming-companion/companion test`, `pnpm lint` and `pnpm typecheck` from the repo root, and fix failures until all three pass (quickstart section 1)
- [X] T064 Run all of quickstart.md, sections 1–4, and tick each item. Record the SC-002 (≤ 200 ms) and SC-007 (< 2 min) observations in the pull request description

---

## Dependencies & Execution Order

### Phase dependencies

- **001 merged** → **Setup (Phase 1)** → **Foundational (Phase 2)** → user stories → **Polish**
- T008 and T009 (spikes) must be done before Phase 2, because they can change the default models and the window settings.

### User story dependencies

| Story | Depends on | Why |
|-------|------------|-----|
| US2 (P1) | Foundational | Answer loop, tools, ask service, card rendering |
| US3 (P1) | Foundational, and T033 from US2 | Rebuilds the ask service after a key becomes valid |
| US1 (P1) | US2 (cards, ask IPC), US3 (setup screen in the renderer state machine) | The overlay shows cards and starts on the setup screen |
| US4 (P2) | US2 (`runAnswerLoop`) | Reuses the same loop in plain Node. Can run in parallel with US3 and US1 |
| US5 (P3) | US2 (cards, ask service), US1 (`renderer/main.ts`) | Follow-ups are rendered and submitted from the overlay |

### Within each story

Tests first, and they fail → pure modules (`src/answer`, `src/model`) → main-process wiring → renderer → manual check.

### Parallel opportunities

- Setup: T003–T007 in parallel after T002. T008 and T009 in parallel with each other.
- Foundational: T010–T013 (tests) together, then T014–T021 together. T022 and T023 come after.
- US2: T024–T027 together, then T028, T031 and T032 together.
- US3: T034–T036 together, then T037 and T039 together.
- US1: T041–T043 together, then T044.
- US4 can start as soon as T029 is done, alongside US3 and US1. T050 and T051 together.
- Polish: T059–T061 together.

## Parallel Example: User Story 2

```bash
# Tests first, all different files:
Task: "T024 tests/tools.test.ts"
Task: "T025 tests/answer-loop.test.ts"
Task: "T026 tests/ask-service.test.ts"
Task: "T027 tests/renderer/cards.test.ts"

# Then independent modules:
Task: "T028 src/answer/tools.ts"
Task: "T031 src/model/ollama-cloud.ts"
Task: "T032 src/renderer/cards.ts"
```

## Implementation Strategy

### MVP (all P1 stories)

1. Phase 1, including both spikes, then Phase 2.
2. US2, and validate it with the offline tests.
3. US3, and validate it with quickstart section 3, steps 1, 2 and 7.
4. US1, and validate it with quickstart section 3 over DST (T048). **Stop and demo**: this is the MVP.

### Incremental delivery

5. US4: the baseline evaluation run (004 T007, was T054) is committed once the maintainer retriever
   is the default. From then on, every prompt or model change includes a before and after compare.
6. US5: follow-ups.
7. Polish: AppImage, README, secrets audit, full quickstart.

## Notes

- No task implements BM25, vector search, fusion or ranking. That work belongs to the maintainer in
  004 (Constitution III).
- Commit after each task or logical group, with Conventional Commits and without AI attribution
  (AGENTS.md).
- Spikes T008 and T009 and tasks T048 and T064 need the maintainer's machine, a real key or
  DST. An agent cannot finish them alone.
