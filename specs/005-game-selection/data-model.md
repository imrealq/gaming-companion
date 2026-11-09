# Data Model: Game Selection at Setup

## Game (companion, constant)

| Field | Type | Value |
|-------|------|-------|
| `id` | string | `dst` |
| `name` | string | `Don't Starve Together` |

`GAMES` holds this one entry; the first entry is the default. `resolveGame(value)` returns the
value when it is in `GAMES`, else the first entry's id.

## Current game (`settings.json`)

| Field | Type | Rule |
|-------|------|------|
| `game` | string, optional | Written by `acceptDisclosure(game)`. Absent or unknown → `dst` (FR-004). |

Existing files without `game` need no migration.
