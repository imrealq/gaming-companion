# IPC Contract Additions: Question History

Adds three channels to the 002 contract ([002 ipc.md](../../002-companion-overlay/contracts/ipc.md)).
Existing channels are unchanged; `question:ask` now also records `ok` results as a side effect.

## `history:list` (invoke)

- **Payload**: none
- **Returns**: `HistoryItem[]` for the current game, newest first, at most 10.

```ts
interface HistoryItem {
  question: string;
  answeredAt: string; // ISO 8601
}
```

## `history:open` (invoke)

- **Payload**: `{ question: string }` — matched by the duplicate key (research R4).
- **Returns**: `HistoryOpenResult`. Never calls the model.

```ts
type HistoryOpenResult
  = | { status: 'ok'; question: string; card: ActionCard; followUps: string[]; pictures: Record<string, CardPicture>; answeredAt: string }
    | { status: 'missing' }; // entry gone (rolled over, or file reset); renderer refreshes the list
```

`pictures` has the same shape as in `AskResult` (spec 006), looked up from the current `wiki.db`.

## `history:clear` (invoke)

- **Payload**: none
- **Returns**: nothing. Empties the current game's list and writes the file (FR-011).

## `CompanionApi` additions

```ts
listHistory(): Promise<HistoryItem[]>;
openHistory(question: string): Promise<HistoryOpenResult>;
clearHistory(): Promise<void>;
```
