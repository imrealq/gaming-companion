# Research: Game Selection at Setup

## R1. Where the game list lives

- **Decision**: A constant in `apps/companion/src/shared/games.ts`.
- **Rationale**: Only the app needs it now. The core already defaults to `dst`, and sync stays DST-only.
- **Alternatives considered**: a registry in the core with per-game wiki URLs and sync rules (needed
  only when a second game is added; deferred with that spec).

## R2. When the game is saved

- **Decision**: Together with the disclosure, when the player presses Continue: `acceptDisclosure(game)`.
- **Rationale**: Continue is the one step every setup path ends with, whether the key was typed or
  came from `OLLAMA_API_KEY`. Saving the key and the game separately would add an IPC call for no gain.
- **Alternatives considered**: saving on every change of the select (writes before setup finishes).

## R3. Players upgrading from 0.1.0

- **Decision**: No migration. A missing `game` resolves to `dst`, and setup is still gated only by
  the key state and `disclosureAccepted`.
- **Rationale**: FR-004, FR-006. Those players already accepted the disclosure, so they never see the
  new select, and DST is the only choice anyway.
