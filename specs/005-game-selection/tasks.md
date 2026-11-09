---

description: "Task list for Game Selection at Setup"
---

# Tasks: Game Selection at Setup

**Input**: Design documents from `specs/005-game-selection/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ipc.md, quickstart.md

**Tests**: Included. contracts/ipc.md defines tests I1–I4.

**Organization**: One user story (US1). All paths are relative to the repository root.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: The user story the task belongs to

## Phase 1: Setup

None. No new packages or configuration.

---

## Phase 2: Foundational (Blocking Prerequisites)

- [X] T001 Create `apps/companion/src/shared/games.ts` exporting `GameOption { id: string; name: string }`, `GAMES: readonly GameOption[] = [{ id: 'dst', name: "Don't Starve Together" }]` (the first entry is the default) and `resolveGame(value: string | undefined): GameOption`, which returns the entry whose id equals `value`, else `GAMES[0]` (data-model.md: "Absent or unknown → `dst`")
- [X] T002 Update `apps/companion/src/shared/ipc-types.ts` per contracts/ipc.md: import `GameOption` from `./games.js`, add `game: GameOption` and `games: GameOption[]` to `AppState`, and change `acceptDisclosure()` to `acceptDisclosure(game: string): Promise<void>`

**Checkpoint**: `pnpm typecheck` lists only the callers that T003–T009 update.

---

## Phase 3: User Story 1 - Pick a Game During Setup (Priority: P1) 🎯 MVP

**Goal**: Setup shows a game list with Don't Starve Together selected; finishing setup saves the game; the overlay hint names it.

**Independent Test**: Start with no settings, finish setup without touching the list, and check that the hint reads "Ask about Don't Starve Together…" and `settings.json` has `"game": "dst"` (quickstart.md, New player).

### Tests for User Story 1 (write first, confirm they fail)

- [X] T003 [P] [US1] In `apps/companion/tests/settings.test.ts`, add: I2, `acceptDisclosure('dst')` writes `"game": "dst"` and a new `createSettings` on the same dir returns `game().id === 'dst'`; I3, a `settings.json` with `"game": "nope"` resolves to `dst`; and a file with no `game` resolves to `dst`. Update the two existing `acceptDisclosure()` calls to pass `'dst'`
- [X] T004 [P] [US1] In `apps/companion/tests/controller.test.ts`, add I1: with no settings, `appState().game` equals `{ id: 'dst', name: "Don't Starve Together" }` and `appState().games` has length 1; and `acceptDisclosure('nope')` saves `dst` (contracts/ipc.md)
- [X] T005 [P] [US1] In `apps/companion/tests/renderer/setup.test.ts`, add: the setup panel renders a `select` with one option, `dst`, selected, above the key field; with `keyState: 'valid'` the select is above Continue
- [X] T006 [P] [US1] In `apps/companion/tests/renderer/state.test.ts`, add `game` and `games` to the `ready` fixture, then add: I4, a ready state opens the overlay (not setup) and the question placeholder is `Ask about Don't Starve Together…`; and on setup, Save and Continue call `api.acceptDisclosure('dst')` (update the existing assertion at the `toHaveBeenCalled()` line). Update `apps/companion/tests/no-secrets.test.ts` to pass the game id through `acceptDisclosure`

### Implementation for User Story 1

- [X] T007 [US1] In `apps/companion/src/main/settings.ts`, add `game?: string` to `StoredSettings`; change `acceptDisclosure()` to `acceptDisclosure(game: string)`, which stores `resolveGame(game).id` and sets `disclosureAccepted = true` in one `write()`; add a `game(): GameOption` getter returning `resolveGame(stored.game)`
- [X] T008 [US1] In `apps/companion/src/main/controller.ts`, add `game: settings.game()` and `games: [...GAMES]` to `appState()`, and change `acceptDisclosure` to `(game: string) => settings.acceptDisclosure(game)`
- [X] T009 [US1] Pass the game id through IPC: `acceptDisclosure(game: string): void` in the handler interface and `ipc.handle('settings:acceptDisclosure', (_e, payload) => h.acceptDisclosure(str(field(payload, 'game'))))` in `apps/companion/src/main/ipc.ts` (payload `{ game }`, like `{ apiKey }`); `acceptDisclosure: game => ipcRenderer.invoke('settings:acceptDisclosure', { game })` in `apps/companion/src/preload/bridge.ts`; `acceptDisclosure: game => controller.acceptDisclosure(game)` in `apps/companion/src/main/index.ts`
- [X] T010 [US1] In `apps/companion/src/renderer/setup.ts`, add `game: string` and `games: GameOption[]` to `SetupView` and change `SetupActions.save(apiKey)` to `save(apiKey: string, game: string)` and `accept()` to `accept(game: string)`; render a labelled `select` (label "Game") from `games` with `game` selected, placed after the disclosure and before the key row or the Continue button; disable it while `keyState === 'checking'`; pass its value to `save` and `accept`
- [X] T011 [US1] In `apps/companion/src/renderer/main.ts`, pass `game: app.game.id` and `games: app.games` to `renderSetup`; make `saveKey(key, game)` call `api.acceptDisclosure(game)` and `accept: game => api.acceptDisclosure(game).then(...)`; keep the chosen game so Retry reuses it; set the question placeholder to `` `Ask about ${app.game.name}…` ``
- [X] T012 [US1] Add styles for the setup select in `apps/companion/src/renderer/styles.css`, matching the existing `.question` input

**Checkpoint**: T003–T006 pass; `pnpm test` is green.

---

## Phase 4: Polish & Cross-Cutting Concerns

- [X] T013 In `apps/companion/README.md`, add one sentence to the "API key" section saying the key screen also has a game list (only Don't Starve Together, selected by default), and add a row `| \`game\` | \`dst\` | — |` to the `settings.json` table
- [X] T014 Run `pnpm typecheck && pnpm lint && pnpm test` (done, green), then the manual steps in `specs/005-game-selection/quickstart.md` (new player and upgrade from 0.1.0)

---

## Dependencies & Execution Order

- T001 → T002 → tests (T003–T006) → implementation.
- Implementation order: T007 → T008 → T009 (main side); T010 → T011 → T012 (renderer side). The two sides touch different files and can run in parallel after T002.
- Polish (T013–T014) after US1.

### Parallel Example: User Story 1

```text
T003 settings.test.ts | T004 controller.test.ts | T005 setup.test.ts | T006 state.test.ts
then: T007–T009 (main) in parallel with T010–T012 (renderer)
```

## Implementation Strategy

US1 is the whole feature and the MVP. Finish T001–T012, check the Phase 3 checkpoint, then polish.
Commit as `feat(companion): choose the game during setup, DST by default`.
