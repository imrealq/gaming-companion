# Research: Companion Overlay App

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md) | **Date**: 2026-11-08

Each entry records a decision, why it was made and what else was considered. Items marked
**Verify** must be confirmed by a short spike before the first implementation task that depends on
them. They do not block the design.

## R1. Desktop shell

- **Decision**: Electron, with a frameless, transparent, always-on-top `BrowserWindow`, a
  `contextIsolation` preload bridge and no Node access in the renderer. Main and preload are bundled
  with esbuild. The renderer is plain TypeScript and CSS with no UI framework.
- **Rationale**: `imrealq/4fun-gaming-companion` already proves this window setup works over a game
  (`apps/overlay/src-shell/window.ts`). The UI is one input, three card layouts and a settings form,
  so a framework adds weight without solving a problem.
- **Alternatives considered**: Tauri (smaller binary, but Rust shell and a second language, and the
  shared core is Node/SQLite); React or Svelte in the renderer (not needed for this UI size).

## R2. Wayland, global hotkey and click-through on the maintainer's machine

- **Context**: The maintainer runs Ubuntu 26.04 in a Wayland session. Under native Wayland,
  Electron's `alwaysOnTop`, `setIgnoreMouseEvents` and focus return are not reliable, and
  `globalShortcut` needs the `GlobalShortcutsPortal` feature. It fails silently when the accelerator
  is taken.
- **Decision**: Run Electron through XWayland (`--ozone-platform=x11`) in this release. Register the
  hotkey with `globalShortcut.register` and treat a `false` return, or no event after registration,
  as a conflict (FR-001 edge case). Hidden and pinned states use `setIgnoreMouseEvents(true,
  { forward: true })` everywhere except the card's own rectangle.
- **Rationale**: This is the configuration the reference app shipped with. Most Linux games,
  including Don't Starve Together through Steam, run as X11 clients, so X11 stacking and key grabs
  behave as expected.
- **Verify** (spike S1): On the maintainer's machine with DST in borderless mode, confirm the hotkey
  fires while the game has focus, the overlay draws above the game, the game receives clicks outside
  the card, and Esc returns focus to the game. If the hotkey fails under XWayland, try native
  Wayland with `GlobalShortcutsPortal` and record the result here.
- **Spike S1 result (2026-11-09, Ubuntu 26.04.1, GNOME on Wayland, Electron 45.2.3 with
  `--ozone-platform=x11`, DST borderless)**: all four checks pass. The hotkey registers and fires
  while the game has focus, the overlay draws above the game, the game receives clicks outside the
  test box, and Esc returns focus to the game. Chromium logs `GetVSyncParametersIfAvailable()
  failed` under XWayland, which has no visible effect.
- **Pinned card on Linux (found in T048)**: `setIgnoreMouseEvents(true, { forward: true })` forwards
  pointer moves only on macOS and Windows. On Linux the renderer never saw the pointer enter the
  pinned card, so its buttons (Dismiss, Unpin, follow-ups) took no clicks. Main now polls the cursor
  every 50 ms against the card rect and turns click-through off only over the card, as spike S1
  did. The `overlay:cardHover` channel is removed.
- **T048 result (2026-11-09, same machine)**:
  - Scripted model: the hotkey shows the question box with focus and Esc hides it (step 3); cards
    render (step 4); a pinned card stays visible while the game takes clicks, and Dismiss, Unpin and
    follow-ups work on it after the fix above (step 5). With a second app holding the hotkey, the
    companion stays open and says how to change it (step 8). With an empty `GC_DATA_DIR`, the
    banner shows the sync command (step 9).
  - Real key (`gemma4:31b`, `fixture` retriever): 5 questions in a row without alt-tab, and
    "Searching the wiki" shows as soon as Enter is pressed. Spear, Deerclops, Log Suit and Spider
    gave correct cards, including "deer clops" with a space. "how do i survice winter?" gave a
    not-found card: the `fixture` retriever matches substrings without ranking, so "survice" finds
    nothing and even "winter" does not rank the Winter page in the top 5 (004 T004 replaces it).
    Spelled correctly, "How do I survive winter?" and "cách sống sót qua mùa đông" both gave
    generic cards in the question's language, from `Guides/Surviving Winter`. Whether they stay
    grounded in the passages is left to the 004 T007 judge.
  - "how do i cràt a log suit" got a Vietnamese card, because the typo carries a Vietnamese
    diacritic. `detectLang` is left as is, so short Vietnamese questions such as "Làm Spear?" stay
    Vietnamese.
  - Follow-ups copied drop rates and counts ("Monster Meat (50%)", "Meat x8"); they now use the
    item name only.
  - While the overlay is shown and not pinned, the full-screen window takes every click, so Esc,
    the hotkey or Dismiss returns to the game. This is the current design; a pinned card lets clicks
    through (FR-003).
- **T064 result (2026-11-09, same machine)**:
  - Sections 1–2: `unshare -rn pnpm test` passes (companion 114, core 82 with 13 skipped).
  - SC-007: first-time key setup finished in under 2 minutes, and a restart did not ask for the
    key again. SC-002: "Searching the wiki" shows as soon as Enter is pressed (by eye, no frame
    count).
  - Step 6: a follow-up is asked as a new question and shows the item name only.
  - Step 7 found three bugs, now fixed: the key screen ignored Esc and the hotkey, so a wrong key
    trapped the player behind the full-screen overlay; a rejected key was saved over a working
    one, because the key was stored before the check; and with `OLLAMA_API_KEY=invalid`, a key
    entered in the app was checked but the ask service kept the environment key. The key is now
    checked first and stored only when Ollama Cloud accepts it (valid or `no_credit`), and an
    entered key wins over the environment for the rest of the run.
  - Electron 45 warned that the sync `safeStorage` calls are deprecated. The app now uses the async
    calls and decrypts the stored key once at startup; a key saved with `encryptString` still
    decrypts with `decryptStringAsync`.
  - Section 4 is the baseline evaluation, moved to 004 T007 (was T054) to run after 004 T004.
- **Chromium sandbox on Ubuntu 24.04 and later**: `kernel.apparmor_restrict_unprivileged_userns = 1`
  stops Electron from creating the user namespace its sandbox needs. Electron then falls back to the
  SUID `chrome-sandbox` helper and aborts, because pnpm installs that file without root ownership.
  The fix is an AppArmor profile that allows `userns` for the Electron binary and for the AppImage,
  in the same form as Ubuntu's own `/etc/apparmor.d/code`, so the sandbox stays on (see the app
  README). Not used: making `chrome-sandbox` setuid root, which would change a hard-linked file in
  the pnpm store, and `--no-sandbox`.
- **Default hotkey**: `CommandOrControl+Shift+Space`. Electron maps it to Ctrl+Shift+Space on
  Linux and Windows and to Cmd+Shift+Space on macOS, so one setting works on all three.
  - On the maintainer's GNOME (checked 2026-11-08) no system binding uses it. Super+Space switches
    the input source (Unikey) and Alt+Space opens the window menu.
  - Avoid these keys:
    - Ctrl+Space, Super+Space and Ctrl+Option+Space: they switch input sources.
    - Alt+Space: it opens the window menu on GNOME and Windows, and PowerToys Run.
    - Cmd+Space and Cmd+Option+Space: Spotlight and Finder search.
    - Shift+Tab and Shift+`: the Steam and Discord overlays.
    - F1–F12 alone and single keys: the game would lose them.
  - Known cost: while the app runs, it takes Ctrl+Shift+Space from other apps (in VS Code it is the
    parameter-hints shortcut). The player can change `hotkey` in `settings.json` (FR-001).
- **Platforms tested in this release**: Ubuntu only.
- **For a later macOS release**: the window needs
  `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` to show over fullscreen spaces,
  and the hotkey may need the Accessibility permission. Windows needs no extra window options.
- **Alternatives considered**: Native Wayland with the portal (hotkey works, but stacking and
  click-through depend on the compositor); a tray-only app (fails US1).

## R3. Model provider and Ollama Cloud access

- **Decision**: Use `ChatOllama` from `@langchain/ollama`, with `baseUrl: "https://ollama.com"` and
  an `Authorization: Bearer <key>` header. The app depends on LangChain's `BaseChatModel` and
  `bindTools`. A small `ModelProvider` factory builds the chat model from `ModelConfiguration` and is
  the only module that knows about Ollama (FR-010).
- **Rationale**: Constitution VI allows `@langchain/ollama` and the provider integration in the app.
  `BaseChatModel` is already a narrow, swappable interface, so no extra wrapper type is needed
  (Constitution V).
- **Default models** (configurable, FR-013): answer model `gemma4:31b`, judge model
  `gpt-oss:120b` (chosen by spike S2, below; planned as `gpt-oss:120b` and `deepseek-v3.1:671b`). Any model other than the answer model satisfies FR-017, but the judge should be a
  general-purpose model, not a coding model. Spike S2 confirms that it is available on Ollama Cloud,
  or picks another general-purpose model.
- **Verify** (spike S2, needs a real key, outside the default tests): call each default model through
  `ChatOllama` with one bound tool and confirm that `tool_calls` come back parsed, that the
  `emit_card` arguments follow the schema in at least 9 of 10 tries, and that an invalid key returns
  HTTP 401. Record the models tested and the results here. The spec lists this as a planning
  assumption, and the default model changes if a model fails it.
- **Spike S2 result (2026-11-09, Free plan key)**:
  - `deepseek-v3.1:671b` was retired on 2026-07-15. `glm-5.3`, `kimi-k3`, `deepseek-v4-pro:0813`
    and `mistral-large-3:675b` are refused on the Free plan, so they were not measured.
  - The models never see the nested `oneOf` card schema: they guess field names (`item`,
    `quantity`, `count` instead of `name`, `qty`). Without the system prompt, `gpt-oss:120b`
    made 10/10 tool calls and 0/10 valid cards. The prompt now spells out each card's exact shape,
    and the spike sends it.
  - With the prompt: `gemma4:31b` 10/10 tool calls, **9/10 valid cards**. `gpt-oss:120b` 0/10,
    because it calls `search_wiki` first as the prompt asks. In the full answer loop on the
    fixture wiki (6 questions), `gpt-oss:120b` gave 2/6 cards and `gpt-oss:20b` 2/6, while
    `gemma4:31b` gave 12/12 over two runs. An invalid key returns HTTP 401.
  - Two loop changes came from the same runs (R4): after the tool budget, models still called
    `search_wiki` with only `emit_card` bound, so the loop now also adds a user message asking for
    the card; and `gpt-oss` sometimes writes the card as JSON text, which the loop now parses.
  - `gemma4:31b` sometimes wrote card text in Vietnamese for an English question, despite the
    prompt rule. The loop now appends "(Write all card text in <language>.)" to the question, with
    the language from `detectLang`. Afterwards, 0 of 21 answers (7 questions, 3 runs) were in the
    wrong language.
- **Alternatives considered**: The `ollama` npm client directly (loses the shared LangChain
  interfaces used by evaluation); the OpenAI-compatible endpoint through `@langchain/openai` (an
  extra package that Constitution VI does not list).

## R4. Answer loop and structured output

- **Decision**: A hand-written loop over `model.bindTools([search_wiki, get_page, emit_card])` with
  at most 4 tool rounds. `emit_card` is the only way to finish. Its arguments are validated with the
  zod `ActionCard` schema. If validation fails once, the error goes back as a tool message and the
  model gets one more try. If it fails again, the app shows the fallback card (FR-008). When the tool
  budget runs out, one last call offers only `emit_card`, and a user message asks for the card
  (with `notFound` when nothing was found). A reply that writes a valid card as JSON text, instead of
  calling `emit_card`, counts as that card (spike S2). The loop records every passage that
  `search_wiki` and `get_page` return, for evaluation (FR-015).
- **Rationale**: This follows `packages/core/src/agent/agent.ts` in the reference app, which already
  handles plain-text replies, invalid cards and budget exhaustion. A visible loop in about 100 lines
  is easier to test with a scripted fake model than an agent framework, and it gives exact control
  over the single-retry rule.
- **Alternatives considered**: `createAgent` with `responseFormat` from `langchain` (its retry policy
  is less direct, and the loop is hidden); Ollama's `format` JSON-schema output after retrieval (adds
  a second call style, and support on cloud models is unverified).

## R5. Retrieval through Shared Wiki Core

- **Decision**: The app imports only the public contract of `@gaming-companion/core`
  ([001 contracts/retrieval.md](../001-shared-wiki-core/contracts/retrieval.md)). `createWikiCore()`
  returns a `WikiRetriever` (a `BaseRetriever`) and a `PageReader` (spec 001 FR-006). `search_wiki`
  and `get_page` are thin `tool()` wrappers that turn results into text with title, section, excerpt
  and source link. Tests use `createFixtureDb()` and `FakeEmbedder` from `@gaming-companion/core/testing` with
  `createWikiCore({ dataDir, retriever: "fixture", embedder })`, so they run against the real
  fixture retriever. Error cases (`no_data`, `incompatible_data`, `invalid_query`, `degraded`) use a
  small wrapper that throws or flags on demand.
- **Page titles**: the core stores DST pages, so many titles end in `/DST` (for example
  `Deerclops/DST`). The prompt tells the model that this suffix is the wiki's page naming and must
  not appear on cards.
- **Embeddings at query time**: the maintainer retriever embeds each query with the local Ollama
  (001 research R5). If it is unreachable, results come back with `degraded: true`. The app logs
  this once per session and keeps answering.
- **Rationale**: FR-005 and Constitution I. The app has no retrieval logic of its own, so
  maintainer-owned ranking (Constitution III) is not touched here.
- **Dependency**: The 001 plan and contract are drafted but not merged. Task generation for this
  feature can start from the draft, but the app may only start importing the core after the 001
  contract and fixture implementation are merged (Constitution, Development Workflow). FR-016's
  retrieval version is `core.retriever.version` (001 contract).

## R6. Vietnamese questions and English wiki queries

- **Decision**: The system prompt tells the model to write `search_wiki` queries in the wiki's
  language (English) and to write card text in the question's language. The tool description says
  the same. There is no separate translation step.
- **Rationale**: The reference app worked this way and the model already reads the question. A
  separate translation call adds latency and another failure point.
- **Test**: A scripted fake model cannot prove that a real model translates queries. The fake tests
  check that the prompt and tool description contain the rule. The answer evaluation set includes
  Vietnamese questions to measure the real behavior.

## R7. "Not found" answers and unknown values

- **Decision**: `GenericCard` gets a required `notFound: boolean`. Mob `health` and `damage` are short
  texts, because DST values often depend on the target or the boss phase (Deerclops: "75 (player) /
  150 (mobs)"). They and craft `station` are nullable, and the renderer shows `null` as "unknown" in the question's
  language. The prompt forbids guessing values.
- **Rationale**: FR-009 and SC-006 need a field that can be checked without a judge. Keeping it on
  the generic card means every answer stays one of three card types, as the spec requires.
- **Alternatives considered**: A fourth `not_found` card type (contradicts FR-006); finding
  "not found" phrases in free text (unreliable across languages).

## R8. Cancelling and timing out requests

- **Decision**: Each question gets a request id and an `AbortController`. A new question aborts the
  previous controller, and the main process drops any result whose id is not the latest. The
  controller also aborts after 40 s, and the renderer then shows the timeout card with a retry
  action. The signal is passed to every LangChain `invoke` call.
- **Rationale**: These are the spec's edge cases for a new question during a running request and for
  requests over 40 seconds. Dropping stale ids still works if a provider ignores the abort signal.

## R9. API key storage

- **Decision**: Encrypt the key with Electron `safeStorage` and store the ciphertext in
  `settings.json` under `userData`, with file mode `0600`. On Linux, if
  `safeStorage.getSelectedStorageBackend()` returns `basic_text`, or encryption is not available, the
  app does not save the key. It explains that a keyring is needed and accepts `OLLAMA_API_KEY` from
  the environment instead. The key never enters logs, error text or IPC responses. The renderer only
  receives `hasKey: boolean`.
- **Rationale**: FR-011 and the constitution's secrets rule. The reference app's plaintext fallback
  is not "secure storage", so it is dropped. `gnome-keyring` is installed on the maintainer's
  machine.
- **Key check**: When a key is saved, the app sends a one-token chat request to the configured model.
  A 401 means the key is invalid. A 402, 403 or 429 with a credit or quota message means the key has
  no credit. Network errors stay separate from key errors (US3 scenario 3).
- **Alternatives considered**: `keytar` (archived); plaintext with `0600` (does not meet FR-011).

## R10. Answer evaluation

- **Decision**: A separate command, `pnpm --filter @gaming-companion/companion eval`, outside `pnpm test` (FR-018). It
  runs the real answer loop over `eval/questions.json` and judges groundedness with
  `createLLMAsJudge` and the RAG groundedness prompt from `openevals`. The judge is a `ChatOllama`
  using the judge model. The command refuses to start if the judge model equals the answer model
  (FR-017). The judge receives the recorded passages as context and the card JSON as output. Not-found
  questions are scored without a judge: they pass when the card has `notFound: true`. Each run is
  saved as JSON under `eval/runs/`. `eval compare <a> <b>` prints per-question and overall changes.
- **Rationale**: Constitution IV and VI. `openevals` is limited to evaluation code by an ESLint
  `no-restricted-imports` rule on `src/**`. The harness is tested with a fake answer model and a fake
  judge.
- **Alternatives considered**: A hand-written judge prompt (`openevals` already provides a reviewed
  groundedness prompt); LangSmith datasets (adds an account and a network dependency).

## R11. Tests

- **Decision**: Vitest for everything. The main-process logic (answer loop, card validation, ask
  service, settings, key check) is tested with a scripted fake `BaseChatModel`, the core's test
  retriever and an in-memory secret store. Card rendering and renderer state are tested with Vitest
  and `happy-dom`. OS-level behavior (stacking, click-through, focus, hotkey) is checked by hand with
  [quickstart.md](./quickstart.md), because it depends on the compositor and the game.
- **Rationale**: Constitution VII. Playwright for Electron cannot check stacking over another app,
  which is the behavior most at risk.

## R12. Native modules and packaging (found during implementation)

- **better-sqlite3 v13 is an N-API module.** The same prebuilt binary loads in Node and in
  Electron 45 (checked with `ELECTRON_RUN_AS_NODE`), so the planned `electron-rebuild`
  `postinstall` (T002) is dropped. Rebuilding in place would also have broken the Node tests,
  because pnpm shares one copy of the module.
- **asar is off in the AppImage.** sqlite-vec finds `vec0.so` with `require.resolve`, which
  returns a path inside `app.asar` that SQLite cannot open, and `asarUnpack` does not change that
  path. With `asar: false`, `vec_version()` loads from the packaged `node_modules`.
- The app lists `better-sqlite3` and `sqlite-vec` as its own dependencies, so the bundled
  `dist/main.cjs` can resolve them and electron-builder packages them.
- **The XWayland flag needs a relaunch.** `app.commandLine.appendSwitch('ozone-platform', 'x11')`
  in the main process is too late: Chromium has already picked Wayland, and the AppImage came up
  with GPU process crashes and no window. Electron always sets the switch to the platform it chose,
  so the check reads its value rather than `hasSwitch`. When it is not `x11`, the main process
  spawns itself (`$APPIMAGE` inside an AppImage, because the mount goes away when the parent
  exits) with `--ozone-platform=x11` and exits. `app.relaunch` lost the AppImage child, so it uses
  `spawn`. electron-builder `executableArgs` only reaches the `.desktop` file, not a direct launch.
