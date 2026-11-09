---

description: "Task list for Recent Question History"
---

# Tasks: Recent Question History

**Input**: Design documents from `specs/007-question-history/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/ipc.md, quickstart.md

**Tests**: Included. quickstart.md lists the cases the automated tests must cover. No test may use the network or a real model (Constitution VII).

**Organization**: Foundational work builds the history store and the typed IPC boundary. US1 records and lists, US2 opens a saved card and "Ask again", US3 keeps lists per game. All paths are relative to the repository root; all work is in `apps/companion`.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: The user story the task belongs to

## Phase 1: Setup

No setup: no new dependencies, folders or config (plan.md Technical Context).

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests (write first, confirm they fail)

- [X] T001 Create `apps/companion/tests/history.test.ts` with a temp dir (pattern from `apps/companion/tests/settings.test.ts`) and cards from `apps/companion/tests/helpers/turns.ts`. Cases: `record('dst', …)` then `list('dst')` returns the entry; a new store on the same dir reads it back (SC-005); the file is `history.json` with mode 0600 and shape `{ version: 1, games: { dst: [...] } }`; recording 11 entries keeps the 10 newest, newest first ("at most **10** entries"); recording `' Chế  Tạo Spear '` after `'chế tạo spear'` leaves one entry, first, with the newer question text and card (research R4 key: NFC, trim, collapse spaces, lowercase); `get('dst', 'CHẾ TẠO SPEAR')` finds it and an unknown question returns `undefined`; a file containing `{`, a file with `version: 2`, and no file all give empty lists and do not throw; an entry whose `card` fails the `ActionCard` schema is dropped while valid ones stay; no `history.json.tmp` is left after a write

### Implementation

- [X] T002 Create `apps/companion/src/main/history.ts`: `createHistory({ dir, logger })` returning `record(game, { question, card, followUps, answeredAt })`, `list(game)` and `get(game, question)`. Load once on create: missing file / bad JSON / unknown `version` → empty and one `logger.info` line; validate each entry's `card` with `ActionCard` from `apps/companion/src/answer/card-schema.ts` and drop failures. Rules from data-model.md: per-game list newest first, "at most **10** entries", duplicate key removes the old entry first. Write on every `record` to `history.json.tmp` then `fs.renameSync` to `history.json`, mode 0600, `mkdirSync(dir, { recursive: true })` first. Make T001 pass
- [X] T003 [P] In `apps/companion/src/shared/ipc-types.ts` add `HistoryItem` and `HistoryOpenResult` exactly as in `specs/007-question-history/contracts/ipc.md`, and `listHistory()` / `openHistory(question)` to `CompanionApi`
- [X] T004 [P] In `apps/companion/src/answer/ask-service.ts` export the existing `cardPictures` function unchanged, so the controller can reuse it (research R3)

**Checkpoint**: The store works on its own; the types compile.

---

## Phase 3: User Story 1 - See Recent Questions (Priority: P1) 🎯 MVP

**Goal**: Answered questions are recorded and listed under the empty question box, newest first.

**Independent Test**: Ask 12 questions, open the overlay with an empty box, and check exactly the last 10 are listed, newest first (spec US1).

### Tests

- [X] T005 [P] [US1] In `apps/companion/tests/controller.test.ts` add `describe('controller history (007 US1)')`, extending `controllerWith` to pass a `history` built on the same temp `dir`: an `ok` ask from a scripted provider (`search`, `emit(craftCard)` from `apps/companion/tests/helpers/turns.ts`) is recorded and `listHistory()` returns `[{ question, answeredAt }]`; a fallback card (`usedFallback: true`) is recorded too (research R2); an ask that times out, errors or is replaced (`stale`) is not recorded (FR-007); a follow-up question asked through `ask` is recorded
- [X] T006 [P] [US1] In `apps/companion/tests/renderer/state.test.ts` add `listHistory` (returning a fixed list) and `openHistory` mocks to `fakeApi`, then: with an empty box the list shows the questions in the given order; typing one character hides it and clearing the box shows it again (US1.3); an empty list renders no list element and no placeholder (US1.4); while `processing` and while a card is `showing` or `pinned` the list is not shown; a question longer than the row is cut with an ellipsis by CSS but the element keeps the full text in `title`
- [X] T007 [P] [US1] In `apps/companion/tests/no-secrets.test.ts` pass a `createHistory({ dir, logger })` to its `createController` call (the new required dep from T008), and add `history:list` and `history:open` responses to the channels it checks for the key

### Implementation

- [X] T008 [US1] In `apps/companion/src/main/controller.ts` add `history: History` to `ControllerDeps`; in `ask`, after the service returns `status: 'ok'`, call `history.record(settings.game().id, { question: question.trim(), card, followUps, answeredAt: new Date().toISOString() })` and return the result unchanged; add `listHistory(): HistoryItem[]` for `settings.game().id`. Make T005 pass
- [X] T009 [US1] In `apps/companion/src/main/ipc.ts` add `listHistory` and `openHistory` to `IpcHandlers` and register `history:list` (no payload) and `history:open` (`{ question }` read with the existing `str(field(...))`) per `contracts/ipc.md`
- [X] T010 [US1] In `apps/companion/src/main/index.ts` create `createHistory({ dir: userData, logger })`, pass it to `createController`, and wire both new handlers into `registerIpc`
- [X] T011 [P] [US1] In `apps/companion/src/preload/bridge.ts` expose `listHistory: () => ipcRenderer.invoke('history:list')` and `openHistory: question => ipcRenderer.invoke('history:open', { question })`
- [X] T012 [US1] In `apps/companion/src/renderer/main.ts` render a `ul.history` under the question box only when the view is `input` and the draft is empty (FR-004: no request running, no card on screen). Fetch with `api.listHistory()` on each such render (research R6) and re-render when it resolves; each `li` is a focusable button with the question as text and `title`. Arrow Down in the box focuses the first entry, Arrow Up/Down move between entries, Arrow Up on the first returns to the box (FR-008). Make T006 pass
- [X] T013 [P] [US1] In `apps/companion/src/renderer/styles.css` style `.history` rows: one line, `text-overflow: ellipsis`, visible focus ring, matching the existing panel look

**Checkpoint**: US1 works on its own: questions are listed; clicking does nothing yet.

---

## Phase 4: User Story 2 - Open a Past Answer (Priority: P1)

**Goal**: Clicking or Enter on an entry shows its saved card at once with no model call, its answer time and an "Ask again" button.

**Independent Test**: Ask a question, ask another, open the first from the list: the card appears with pictures, the time and "Ask again", and the provider got no new call (SC-001, SC-002).

### Tests

- [X] T014 [P] [US2] In `apps/companion/tests/controller.test.ts` add `describe('controller history (007 US2)')`: `openHistory(question)` returns `{ status: 'ok', question, card, followUps, pictures, answeredAt }` with pictures from `t.core` for the card names; the scripted provider records no new turn (SC-002); an unknown question returns `{ status: 'missing' }`; an "Ask again" `ask` that errors leaves the stored entry and its `answeredAt` unchanged; a picture lookup that throws gives `pictures: {}` and still `ok`
- [X] T015 [P] [US2] In `apps/companion/tests/renderer/state.test.ts`: clicking an entry calls `openHistory` (not `ask`) and shows the card; Arrow Down + Enter opens the newest entry the same way (SC-003: 2 key presses); the card shows the answered-at text and an "Ask again" button; clicking "Ask again" calls `ask` with the full question, shows `processing`, and the resulting card has no answered-at line and no "Ask again"; a `missing` result re-renders the list; opening an entry does not change the list order; pin and follow-up on an opened card behave as on a fresh card (US2.4)
- [X] T016 [P] [US2] In `apps/companion/tests/renderer/cards.test.ts`: `renderCard` with an `answeredAt` option renders the time in the card language ("5 phút trước" / "5 min ago" for 5 minutes ago, a date after 24 h, research R7) and a `[data-action="ask-again"]` button; without it renders neither

### Implementation

- [X] T017 [US2] In `apps/companion/src/main/controller.ts` add `openHistory(question): Promise<HistoryOpenResult>`: `history.get(settings.game().id, question)`, `missing` if absent, else return the entry with `pictures: await cardPictures(core, entry.card, logger)`. No provider or service call. Wire it to `history:open` from T009/T010. Make T014 pass
- [X] T018 [US2] In `apps/companion/src/renderer/cards.ts` add an optional `answeredAt?: string` argument to `renderCard`; when set, add a small relative-time line with `Intl.RelativeTimeFormat` (`vi` or `en` from the existing `lang`, a date after 24 h) and an "Ask again" / "Hỏi lại" button with `data-action="ask-again"`. Make T016 pass
- [X] T019 [US2] In `apps/companion/src/renderer/main.ts` add `answeredAt?: string` to the `showing | pinned` view; clicking or pressing Enter on a list entry calls `api.openHistory(question)` and shows `{ name: 'showing', question, card, followUps, pictures, answeredAt }`, or refreshes the list on `missing`; in `cardView` handle `data-action="ask-again"` by calling `submit(v.question)`. Pass `v.answeredAt` to `renderCard`. Make T015 pass

**Checkpoint**: US1 and US2 together deliver the whole P1 feature.

---

## Phase 5: User Story 3 - History Per Game (Priority: P2)

**Goal**: Each game has its own list.

**Independent Test**: Record entries for two game ids and check each list holds only its own (spec US3).

- [X] T020 [US3] In `apps/companion/tests/history.test.ts` add: entries recorded for `'dst'` and `'other'` are listed only under their own game, the 10-entry cap applies per game, and `get` does not cross games. In `apps/companion/tests/controller.test.ts` add one case that `listHistory` and `openHistory` use `settings.game().id` (with GAMES holding only DST, assert the recorded key is `'dst'`). These should already pass from T002/T008/T017; fix the code if not

---

## Phase 6: Polish & Cross-Cutting Concerns

- [X] T021 Run `pnpm --filter @gaming-companion/companion test` and `pnpm lint` from the repo root; fix failures
- [X] T022 Build and run the app and follow the manual steps in `specs/007-question-history/quickstart.md` (1–9); note any step that fails in this file under a "Manual check" line
- [X] T023 [P] In `apps/companion/README.md`, next to the Pin paragraph, add one line on the recent-question list and "Ask again"

---

## Dependencies & Execution Order

- **Phase 2** (T001–T004) blocks everything. T001 → T002; T003 and T004 are independent.
- **US1** (T005–T013) needs Phase 2. T008 → T009 → T010; T011 needs T003; T012 needs T003 and T011.
- **US2** (T014–T019) needs US1's wiring (T008–T012): it adds the open path to the same controller, IPC and list.
- **US3** (T020) needs T002 and T008; it can run alongside US2.
- **Polish** after all stories.

## Parallel Examples

- Phase 2: T003 and T004 together, while T001 → T002 runs.
- US1: T005, T006, T007 together (tests); then T011 and T013 alongside T008–T010.
- US2: T014, T015, T016 together (tests); T018 alongside T017.

## Implementation Strategy

1. **MVP** = Phase 2 + US1 + US2. US1 alone shows a list that does nothing on click, so ship them together; both are P1.
2. Then US3 (tests only; per-game keying is built in from T002).
3. Polish, manual quickstart, then open the PR.
