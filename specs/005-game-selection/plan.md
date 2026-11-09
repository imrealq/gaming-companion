# Implementation Plan: Game Selection at Setup

**Branch**: `feat/game-selection` | **Date**: 2026-11-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/005-game-selection/spec.md`

## Summary

The companion gets a fixed game list with one entry, `dst`. The setup screen renders it as a select
above the key field, with DST selected. Finishing setup (Continue after a valid key) saves `game` in
`settings.json`; an unset or unknown value resolves to `dst`. `AppState` carries the current game, and
the question hint uses its name. Core, sync, prompt and retrieval are not touched. Details are in
[research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript ~6.0, Node 22 LTS, Electron (as in 002)

**Primary Dependencies**: No new dependencies

**Storage**: New optional `game` field in the companion's `settings.json`

**Testing**: Vitest (settings, controller, renderer with `happy-dom`)

**Target Platform**: Linux desktop, as in 002

**Project Type**: `apps/companion` only

**Performance Goals**: N/A

**Constraints**: No network or real model in tests (Constitution VII). DST answers unchanged.

**Scale/Scope**: One game, one new field, one select on the setup screen

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|-----------|-------|--------|
| I. Shared core, separate surfaces | Only the app changes. It still calls `createWikiCore()` with the core default, which is `dst`. | Pass |
| II. Local-first retrieval | No storage or search changes. | Pass |
| III. Maintainer-authored retrieval | Not touched. | Pass |
| IV. Measured quality | Prompt and model are unchanged, so no new evaluation run is required. | Pass |
| V. Replaceable boundaries | No new interfaces; the game list is a constant. | Pass |
| VI. Minimal LangChain runtime | No dependency changes. | Pass |
| VII. Deterministic offline tests | Tests use the existing fakes. | Pass |
| Technical constraints | DST stays the only game. | Pass |

**Post-design re-check (after Phase 1)**: Pass. Nothing for Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/005-game-selection/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R3
├── data-model.md        # Phase 1: Game, current-game setting
├── quickstart.md        # Phase 1: validation steps
├── contracts/
│   └── ipc.md           # changes to 002's IPC contract
└── tasks.md             # Phase 2 (/speckit-tasks), not created here
```

### Source Code (files touched)

```text
apps/companion/src/
├── shared/games.ts         # NEW: GAMES = [{ id: 'dst', name: "Don't Starve Together" }], resolveGame()
├── main/settings.ts        # `game` field; acceptDisclosure(game) saves it; game() getter
├── main/controller.ts      # AppState.game, AppState.games; acceptDisclosure(game)
├── main/ipc.ts             # acceptDisclosure passes the game id
├── preload/bridge.ts       # same
├── shared/ipc-types.ts     # see contracts/ipc.md
├── renderer/setup.ts       # game select above the key field and above Continue
└── renderer/main.ts        # hint from app.game.name; pass the selected game on accept
apps/companion/tests/       # settings, controller and setup tests for the cases below
```

**Structure Decision**: The list lives in `shared/` so both main and renderer can import it without
an extra IPC call. It moves to the core when a second game needs sync and data per game.

## Complexity Tracking

None.
