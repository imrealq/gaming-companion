# Quickstart: Validate Game Selection at Setup

## Offline tests

```bash
pnpm test        # includes I1–I4 (contracts/ipc.md)
pnpm typecheck && pnpm lint
```

## New player (US1)

1. Start with an empty `userData` folder: `pnpm companion`.
2. Setup shows the game list with Don't Starve Together selected.
3. Enter the key and press Continue without touching the list.
4. The hint reads "Ask about Don't Starve Together…"; `settings.json` has `"game": "dst"`.
5. Restart: setup is not shown.

## Upgrade from 0.1.0

Keep an existing `settings.json` (no `game`): the app opens straight to the overlay with the DST hint.
