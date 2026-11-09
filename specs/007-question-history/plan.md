# Implementation Plan: Recent Question History

**Branch**: `docs/question-history` | **Date**: 2026-11-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/007-question-history/spec.md`

## Summary

The main process gets a small history store, `history.json` in Electron `userData` next to
`settings.json`, holding up to 10 entries per game. The controller records every `ok` answer after
`ask` returns. Two new IPC channels let the renderer list entries and open one. Opening re-validates
the stored card, looks its pictures up again from the current `wiki.db` and returns it with no model
call. The renderer shows the list under an empty question box (keyboard and mouse), and a card
opened from history shows its answer time and an "Ask again" button that goes through the normal
`question:ask` path. Details are in [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript ~6.0, Node 22 LTS, Electron (as in 002)

**Primary Dependencies**: No new dependencies (`zod` already validates cards)

**Storage**: One JSON file, `<userData>/history.json`, mode 0600, written atomically (temp file + rename). Pictures are not stored.

**Testing**: Vitest. History store with a temp dir, controller with the fake core and scripted provider, renderer with `happy-dom`.

**Target Platform**: Linux desktop, as in 002

**Project Type**: `apps/companion` only (main, preload, shared, renderer). `packages/core` and `apps/mcp` are untouched.

**Performance Goals**: Open from history in under 0.2 s (SC-001): one JSON read already in memory plus one picture lookup (under 10 ms per 006).

**Constraints**: No model call on open (SC-002). No network in tests (Constitution VII). A missing or broken file must not break the overlay (SC-004).

**Scale/Scope**: 10 entries × 1 game today; a card is a few KB, so the file stays well under 100 KB.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|-----------|-------|--------|
| I. Shared core, separate surfaces | History is an app concern (what this player asked), not wiki data; it stays in the companion. Pictures still come from the core reader. MCP untouched. | Pass |
| II. Local-first retrieval | History is a local file; nothing is sent anywhere (FR-009). Retrieval unchanged. | Pass |
| III. Maintainer-authored retrieval | No search, ranking or fusion code is touched. | Pass |
| IV. Measured quality | Prompt, model and retrieval unchanged, so no evaluation run is required. | Pass |
| V. Replaceable boundaries | No new interface; the store is a plain module like `settings.ts`, with `dir` injected for tests. | Pass |
| VI. Minimal LangChain runtime | No dependency changes. | Pass |
| VII. Deterministic offline tests | Temp dirs, fake core, scripted provider. | Pass |
| Technical constraints | DST stays the only game; entries are keyed by game id so a second game needs no change. | Pass |

**Post-design re-check (after Phase 1)**: Pass. Nothing for Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/007-question-history/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   └── ipc.md           # New history channels and the opened-card result
├── checklists/
│   └── requirements.md
└── tasks.md             # /speckit-tasks (not created here)
```

### Source Code (repository root)

```text
apps/companion/
├── src/
│   ├── main/
│   │   ├── history.ts        # NEW: load, record, list, get; 10 per game; atomic write
│   │   ├── controller.ts     # record after ok ask; listHistory(), openHistory()
│   │   ├── ipc.ts            # history:list, history:open
│   │   └── index.ts          # create the store in userData, wire it in
│   ├── answer/
│   │   └── ask-service.ts    # export cardPictures for reuse on open
│   ├── shared/ipc-types.ts   # HistoryItem, HistoryOpenResult, CompanionApi additions
│   ├── preload/bridge.ts     # expose listHistory, openHistory
│   └── renderer/
│       ├── main.ts           # list under empty box, open, "Ask again", answeredAt on view
│       ├── cards.ts          # optional answered-at line and "Ask again" button
│       └── styles.css        # list styles
└── tests/
    ├── history.test.ts       # NEW
    ├── controller.test.ts    # record / open / no model call
    └── renderer/state.test.ts, cards.test.ts
```

**Structure Decision**: Everything lives in `apps/companion`, following the existing split: file
I/O in `main/`, the typed boundary in `shared/ipc-types.ts`, view state in `renderer/main.ts`.
