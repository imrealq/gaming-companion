# Data Model: Recent Question History

## History File

`<userData>/history.json`, mode 0600.

```json
{
  "version": 1,
  "games": {
    "dst": [
      {
        "question": "chế tạo spear",
        "card": { "type": "craft", "...": "ActionCard as returned by the answer loop" },
        "followUps": ["..."],
        "answeredAt": "2026-11-09T10:15:00.000Z"
      }
    ]
  }
}
```

## History Entry

| Field | Type | Rule |
|-------|------|------|
| `question` | string | As typed, trimmed; non-empty |
| `card` | `ActionCard` | Must pass the `ActionCard` schema on load, else the entry is dropped |
| `followUps` | string[] | As returned with the card |
| `answeredAt` | ISO 8601 string | Time the `ok` result came back |

Not stored: `pictures` (looked up on open, research R3), `usedFallback`, `requestId`.

## Rules

- Per game list, newest first, at most **10** entries (FR-002). Adding an 11th drops the last.
- Duplicate key (research R4): the old entry is removed before the new one is put first (FR-006).
- Only `status: 'ok'` results are recorded (FR-007).
- Load failure of any kind → empty history, log once (SC-004).

## Renderer View Change

The `showing` / `pinned` view gains an optional `answeredAt?: string`. Set only when the card was
opened from history; a fresh answer leaves it unset. When set, the card shows the time and
"Ask again". "Ask again" → `processing` → `showing` without `answeredAt`, and the store replaces the
entry (it is a duplicate key).

```text
input (empty box, list shown) ──click/Enter entry──▶ showing{answeredAt}
showing{answeredAt} ──Ask again──▶ processing ──ok──▶ showing
```
