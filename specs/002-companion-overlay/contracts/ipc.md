# Contract: Renderer ↔ Main IPC

The preload bridge exposes `window.companion` through `contextBridge`. The renderer has no Node
access. The API key never crosses this boundary in either direction, except once inside
`settings.saveKey`.

## Invoke (renderer → main, returns a Promise)

| Channel | Request | Response |
|---------|---------|----------|
| `app:state` | — | `{ keyState: KeyState, hasWikiData: boolean, syncCommand: string, hotkey: string, hotkeyError: string \| null, disclosureAccepted: boolean }` |
| `settings:saveKey` | `{ apiKey: string }` | `{ keyState: KeyState, message: string \| null }` (runs the key check from research R9) |
| `settings:acceptDisclosure` | — | `void` |
| `question:ask` | `{ requestId: string, question: string }` | `AskResult` |
| `question:cancel` | `{ requestId: string }` | `void` |

```ts
type KeyState = "missing" | "checking" | "valid" | "invalid" | "no_credit" | "unreachable" | "no_keyring";

type AskResult =
  | { status: "ok"; requestId: string; card: ActionCard; followUps: string[]; usedFallback: boolean }
  | { status: "error"; requestId: string; kind: "timeout" | "network" | "auth" | "no_credit" | "no_wiki_data"; message: string; retryable: boolean }
  | { status: "stale"; requestId: string };
```

The main process answers `status: "stale"` for any request that a newer `question:ask` replaced. The
renderer ignores stale responses.

`no_wiki_data` carries the sync command in `message` (spec edge case). `auth` and `no_credit` let
the renderer open the key screen (US3 scenario 3).

## Send (renderer → main, no reply)

| Channel | Payload | Effect |
|---------|---------|--------|
| `overlay:hide` | — | Hide the window, make it click-through and return focus to the previous application |
| `overlay:pin` | `{ rect: { x, y, width, height } }` | Keep the window visible. Only `rect` takes input, and the game receives everything else (FR-003). |
| `overlay:unpin` | — | Back to the input state |
| `overlay:cardHover` | `boolean` | While pinned, `true` when the pointer enters the card and `false` when it leaves. Main turns click-through off only while the pointer is over the card (FR-003). |

## Events (main → renderer)

| Channel | Payload | When |
|---------|---------|------|
| `overlay:shown` | — | The hotkey opened the overlay. The renderer focuses the question box. |
| `overlay:toggleHide` | — | The hotkey was pressed while the overlay was open. |
