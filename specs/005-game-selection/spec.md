# Feature Specification: Game Selection at Setup

**Feature Branch**: `feat/game-selection`

**Created**: 2026-11-09

**Status**: Draft

**Input**: User description: "Chỉ cần nhập key, chọn game (mặc định là game đầu tiên). Chưa cần thêm game. Mặc định là Don't Starve Together (DST) khi người dùng chưa chọn game khác."

**Depends on**: [002-companion-overlay](../002-companion-overlay/spec.md), merged. Its setup screen asks only for the API key, and the app answers only about DST.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Pick a Game During Setup (Priority: P1)

On the setup screen the player enters the API key and picks the game. The game list has one entry, Don't Starve Together, and it is already selected, so a player who does nothing still gets DST. The overlay then names the chosen game.

**Why this priority**: It is the whole feature: the choice exists and DST is the default.

**Independent Test**: Start the app with no settings, finish setup without touching the game list, and check that the overlay hint names DST and a DST question is answered.

**Acceptance Scenarios**:

1. **Given** no settings, **When** the setup screen opens, **Then** it shows the key field and a game list with Don't Starve Together selected.
2. **Given** the player saves a valid key without changing the game, **When** setup finishes, **Then** the current game is DST and the question hint names it.
3. **Given** setup has finished, **When** the app restarts, **Then** the saved game is still current and setup is not shown again.

---

### Edge Cases

- Existing settings from 0.1.0 have no saved game: the current game is DST and setup is not shown again.
- The saved game is not in the list: the current game is DST.
- The key is already valid (for example from `OLLAMA_API_KEY`) and only the disclosure is left: the game list is still shown above Continue.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The setup screen MUST show a game list next to the key field.
- **FR-002**: The game list MUST contain Don't Starve Together only, selected by default.
- **FR-003**: Finishing setup MUST save the selected game.
- **FR-004**: When no game is saved, or the saved game is not in the list, the current game MUST be DST.
- **FR-005**: The question hint in the overlay MUST name the current game.
- **FR-006**: Players who finished setup in 0.1.0 MUST NOT see setup again.

### Key Entities

- **Game**: id and display name. Only `dst` / "Don't Starve Together".
- **Current game**: the game saved with the app settings; DST when unset.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new player finishes setup with the same number of actions as in 0.1.0 (the default game needs no action).
- **SC-002**: Answers for DST are unchanged: the answer evaluation gives the same results before and after.

## Assumptions

- The list is fixed in the app; adding games, per-game sync, and changing the game after setup are out of scope and come with the spec that adds a second game.
- The answer prompt, wiki data and sync stay DST-only.
