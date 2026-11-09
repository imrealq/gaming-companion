# Research: Recent Question History

No open questions remained in Technical Context; these are the design decisions.

## R1. Where history lives

- **Decision**: Main process, `<userData>/history.json`, one file for all games: `{ version: 1, games: { [gameId]: Entry[] } }`.
- **Rationale**: `settings.json` already lives there with the same lifetime. The main process owns disk; the renderer only talks IPC (002 contract). JSON is enough for 10 entries.
- **Alternatives**: renderer `localStorage` (would work, but splits app state across two places and is harder to test with the existing controller tests); a table in `wiki.db` (that file is wiki data rebuilt by sync and shared with MCP, and history is per player, not per wiki).

## R2. When to record

- **Decision**: In `controller.ask`, after the service returns `status: 'ok'`, using `settings.game()` at that moment. Fallback cards (`usedFallback`) are recorded too.
- **Rationale**: One place sees every successful answer, including follow-ups and "Ask again", which both go through `question:ask`. `error` and `stale` (cancel, timeout, replaced) are never recorded (FR-007). A fallback answer still cost a call, so showing it again is useful and honest.
- **Alternatives**: recording in the renderer after `onResult` (needs an extra write channel and trusts the renderer with the card).

## R3. Pictures

- **Decision**: Store only the card, follow-ups, question and time. On open, run the existing `cardPictures` (exported from `ask-service.ts`) against the current `wiki.db`.
- **Rationale**: Pictures are base64 `data:` URLs of 15–20 KB each; ten cards could make the file over 1 MB for no gain. Looking up again also covers the "picture gone after re-sync" edge case: the name simply has no picture.
- **Alternatives**: store `pictures` as returned (bigger file, stale pictures after sync).

## R4. Duplicates

- **Decision**: Key = `question.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase()`. Recording a key that exists removes the old entry and puts the new one first.
- **Rationale**: Matches the spec ("ignoring case and surrounding spaces"); NFC makes Vietnamese typed with different input methods compare equal. The shown question is the newest one as typed.

## R5. Reading a broken or old file

- **Decision**: On load, a missing file, bad JSON or unknown `version` gives empty history and one log line. Each entry's card is checked with the existing `ActionCard` zod schema; entries that fail are dropped. Writes go to `history.json.tmp` then `rename`, mode 0600.
- **Rationale**: SC-004 (a broken store must not change today's behaviour); a card schema change in a later release must not crash the overlay. Rename keeps a crash mid-write from leaving half a file.

## R6. Renderer flow

- **Decision**: The renderer fetches the list (`history:list`) each time the input view renders with an empty box, and shows it under the box. Arrow Down from the box moves focus into the list, Arrow Up/Down move, Enter or click opens (`history:open`). The opened card uses the existing `showing` view with an extra `answeredAt`; when set, the card shows the time and an "Ask again" button that calls the normal `submit(question)`.
- **Rationale**: Reuses pin, follow-ups and Esc behaviour as-is (US2 scenario 4). Fetching on render keeps the list fresh after every answer without a push channel.
- **Alternatives**: push updates from main (more channels for no visible gain).

## R7. Time display

- **Decision**: Relative short text, always in English with no label: "5 min. ago", "3 hr. ago", switching to a date after 24 h. Uses `Intl.RelativeTimeFormat('en')`, no dependency. (Changed after testing: the card language no longer picks the time language.)
