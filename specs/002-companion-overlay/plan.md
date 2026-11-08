# Implementation Plan: Companion Overlay App

**Branch**: `feat/companion-overlay` | **Date**: 2026-11-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-companion-overlay/spec.md`

## Summary

This feature is an Electron overlay app. A global hotkey opens a question box over the game. The
answer loop calls `search_wiki` and `get_page` on Shared Wiki Core's retrieval contract and finishes
by calling `emit_card`. The app validates the card with zod, retries once, and otherwise shows a
fallback card. The model is Ollama Cloud through `ChatOllama` from `@langchain/ollama`, behind a
small `ModelProvider` seam. The API key is stored with Electron `safeStorage`. A separate evaluation
command scores groundedness with `openevals` and a judge model that differs from the answer model.
It also checks not-found handling and saves runs that can be compared. The window setup, card types,
answer loop and prompt rules are adapted from `imrealq/4fun-gaming-companion`. Details are in
[research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript ~6.0, Node 22 LTS (main process and tests), current stable
Electron, pinned at implementation

**Primary Dependencies**: `electron`, `@langchain/core`, `@langchain/ollama`, `zod`,
`@gaming-companion/core` (workspace, spec 001), `esbuild` (build), `electron-builder`
(AppImage). Evaluation only: `openevals`

**Storage**: `settings.json` in Electron `userData`. The key is stored as `safeStorage` ciphertext
with file mode 0600. Wiki data is the core's SQLite file, which this app reads but does not own.
Evaluation runs are JSON files in `apps/companion/eval/runs/`.

**Testing**: Vitest, with `happy-dom` for the renderer. Tests use a scripted fake `BaseChatModel`
and the core's test retriever. A manual checklist covers OS-level overlay behavior.

**Target Platform**: Linux desktop (Ubuntu 26.04, Wayland session), with Electron running through
XWayland (research R2). The release ships as an AppImage.

**Project Type**: Desktop app in a pnpm workspace, alongside the core package and the MCP server

**Performance Goals**: The processing state appears within 200 ms of submitting (SC-002). Each
request times out at 40 s.

**Constraints**: There is no network or real model in the default tests (Constitution VII). The API
key never appears in logs or IPC. The renderer has no Node access. Exclusive fullscreen is not
supported.

**Scale/Scope**: One player, one game (DST), three card types, two screens (key setup and overlay),
and an evaluation set of at least 10 answerable and 5 unanswerable questions

**Open items** (spikes, not blockers): S1, overlay behavior under XWayland with DST (R2). S2, tool
calling and schema adherence for the default Ollama Cloud models (R3).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|-----------|-------|--------|
| I. Shared core, separate surfaces | The app imports only the public contract of `@gaming-companion/core` and nothing from the MCP server. The app owns its LLM calls. | Pass |
| II. Local-first retrieval | The app adds no storage or search of its own and reads the core's per-game SQLite file. | Pass |
| III. Maintainer-authored retrieval | The app has no BM25, vector, fusion or ranking code. Tools only format the core's results. | Pass |
| IV. Measured quality | Answer evaluation covers groundedness and not-found handling, with saved and comparable runs. Prompt and model changes need a before and after compare. | Pass |
| V. Replaceable boundaries | There are 3 seams, each needed by a planned change or a test: `ModelProvider` (OpenRouter is planned, and tests need a fake), the core retrieval contract (the maintainer replaces the implementation), and the secret store (tests need an in-memory one). No other abstractions. | Pass |
| VI. Minimal LangChain runtime | The app runtime uses `@langchain/core` and `@langchain/ollama`. `openevals` is limited to `eval/` with an ESLint `no-restricted-imports` rule. The `langchain` package is not needed. | Pass |
| VII. Deterministic offline tests | A scripted model, the core's test retriever and fake timers. Real-model evaluation and spikes have separate scripts. | Pass |
| Technical constraints | TypeScript. The first provider is Ollama Cloud with the user's key. DST only. Sync stays a command. The secret is in `safeStorage` or an environment variable and is never logged. | Pass |
| Workflow | The app imports `@gaming-companion/core` only after the 001 contract and fixture implementation are merged. Tasks can be generated from the 001 draft. | Pass, with a dependency |

**Post-design re-check (after Phase 1)**: Pass. The contracts add no new boundaries beyond those
three. Evaluation imports stay inside `eval/`. There is nothing to put in Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/002-companion-overlay/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R11, spikes S1–S2
├── data-model.md        # Phase 1: card, config, attempt, evaluation entities
├── quickstart.md        # Phase 1: offline tests, spikes, manual overlay check, evaluation
├── contracts/
│   ├── action-card.md          # zod card schema, emit_card tool, rendering
│   ├── ipc.md                  # renderer ↔ main channels
│   ├── model-and-retrieval.md  # ModelProvider, tools, what the app needs from the core
│   └── evaluation-cli.md       # eval run / compare
└── tasks.md             # Phase 2 (/speckit-tasks), not created here
```

### Source Code (repository root)

```text
pnpm-workspace.yaml                # shared with 001: packages/*, apps/*
packages/core/                     # spec 001 (dependency, not built here)

apps/companion/
├── package.json                   # name "companion"; scripts: start, build, dist, test, eval, spike:tools
├── build.mjs                      # esbuild for main + preload + renderer
├── prompts/
│   └── system.v1.txt              # versioned prompt; version recorded in eval runs
├── src/
│   ├── main/                      # Electron main process
│   │   ├── index.ts               # app lifecycle, XWayland switch, wiring
│   │   ├── window.ts              # overlay window, show/hide/pin, click-through
│   │   ├── hotkey.ts              # register, conflict detection
│   │   ├── ipc.ts                 # channels from contracts/ipc.md
│   │   └── settings.ts            # settings.json, safeStorage, env overrides
│   ├── preload/
│   │   └── bridge.ts              # contextBridge → window.companion
│   ├── answer/                    # no Electron imports, so it can be tested in Node
│   │   ├── card-schema.ts         # ActionCard zod schema + type coercion
│   │   ├── tools.ts               # search_wiki, get_page, emit_card; collects passagesUsed
│   │   ├── answer-loop.ts         # tool loop, single retry, fallback, abort signal
│   │   ├── ask-service.ts         # request ids, cancel stale, 40 s timeout, error mapping
│   │   └── follow-ups.ts          # up to 2 suggestions per card
│   ├── model/
│   │   ├── provider.ts            # ModelProvider interface
│   │   ├── ollama-cloud.ts        # ChatOllama + key check
│   │   └── scripted.ts            # scripted fake for tests and the eval harness tests
│   └── renderer/
│       ├── index.html
│       ├── main.ts                # state machine from data-model.md
│       ├── cards.ts               # card rendering
│       ├── setup.ts               # key screen + disclosure
│       └── styles.css
├── eval/
│   ├── questions.json             # ≥10 answerable + ≥5 unanswerable
│   ├── run.ts                     # eval run
│   ├── compare.ts                 # eval compare
│   ├── judge.ts                   # openevals groundedness judge
│   └── runs/                      # saved runs, committed
├── spikes/
│   └── tool-calls.ts              # S2, real model, not in tests
└── tests/
    ├── answer-loop.test.ts
    ├── card-schema.test.ts
    ├── ask-service.test.ts
    ├── follow-ups.test.ts
    ├── settings.test.ts
    ├── renderer/cards.test.ts
    ├── renderer/state.test.ts
    └── eval/harness.test.ts
```

**Structure Decision**: The app lives in `apps/companion` in a pnpm workspace that it shares with
`packages/core` (001) and the MCP server (003). `src/answer` and `src/model` do not import
Electron, so the evaluation harness runs the same answer loop in plain Node, and tests do not need
an Electron runtime. 001 adds `pnpm-workspace.yaml` with `packages/*`, and the first task of this
feature adds `apps/*` to it.

## Delivery Order

1. Spikes S1 (manual overlay check under XWayland) and S2 (Ollama Cloud tool calls). Record the
   results in research.md. If S2 fails for the default model, pick another model before step 3.
2. `answer/` and `model/` with a scripted model and the core's test retriever (US2, P1), tests first.
3. Settings, key check and key screen (US3, P1).
4. Electron shell: window, hotkey, IPC, renderer states and cards (US1, P1). Then the manual
   quickstart section 3.
5. Evaluation harness, its offline tests, then the first real run as the baseline (US4, P2).
6. Follow-up suggestions (US5, P3).

## Risks

| Risk | Mitigation |
|------|------------|
| Overlay stacking, click-through or hotkey fails on the Wayland desktop | Spike S1 first. Fall back to native Wayland with `GlobalShortcutsPortal`. Exclusive fullscreen is already out of scope. |
| Default Ollama Cloud model handles tool calls or the union schema poorly | Spike S2. The model is configurable. Type coercion and the single retry already handle common slips. |
| The 001 contract changes before merge, or lacks a retrieval version (FR-016) | [contracts/model-and-retrieval.md](./contracts/model-and-retrieval.md) maps each app need to a 001 API and raises the version gap. Recheck the mapping when 001 merges. |
| Electron native module rebuild for the core's SQLite driver | Run `@electron/rebuild` on install, as the reference app did with `rebuild-native.mjs`. |

## Complexity Tracking

There are no constitution violations, so this section is empty.
