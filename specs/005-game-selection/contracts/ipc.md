# Contract: IPC Changes

Changes to [002 contracts/ipc.md](../../002-companion-overlay/contracts/ipc.md). Other channels are unchanged.

```ts
export interface GameOption {
  id: string;
  name: string;
}

export interface AppState {
  // ...existing fields
  game: GameOption;     // current game, DST when unset
  games: GameOption[];  // the setup list; one entry for now
}

export interface CompanionApi {
  // ...existing methods
  acceptDisclosure(game: string): Promise<void>;  // was acceptDisclosure()
}
```

- `acceptDisclosure` with an id not in `games` saves `dst`.

## Renderer

- Setup shows a select built from `games`, with `game` selected, above the key field and above Continue.
- The question hint is `Ask about <game.name>…`.

## Tests

- I1: with no settings, `appState().game.id === 'dst'` and the setup select has DST selected.
- I2: `acceptDisclosure('dst')` writes `"game": "dst"`; a new settings object from the same dir returns `dst`.
- I3: `"game": "nope"` in `settings.json` resolves to `dst`.
- I4: settings from 0.1.0 (`disclosureAccepted: true`, no `game`) open the overlay, not setup, and the hint names DST.
