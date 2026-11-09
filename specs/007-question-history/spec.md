# Feature Specification: Recent Question History

**Feature Branch**: `docs/question-history`

**Created**: 2026-11-09

**Status**: Draft

**Input**: User description: "Viết spec lưu trữ và hiển thị lịch sử 5-10 câu hỏi gần nhất. Click vào câu hỏi hiển thị lại tránh tốn API? (chưa chắc)" Clarified: a click shows the saved card with an "Ask again" button (option A); history is kept on disk across restarts (option A). Follow-up from testing: "bỏ chữ answer hoặc trả lời; chỉ hiển thị thời gian mặc định bằng tiếng anh với tất cả chữ bất kể tiếng anh và việt; thêm clear history ở cuối trái".

**Depends on**: [002-companion-overlay](../002-companion-overlay/spec.md) (question box and answer cards) and [006-entity-images](../006-entity-images/spec.md) (pictures on cards), both merged.

## Overview

The overlay keeps the player's last 10 answered questions for the current game. When the question box is open and empty, the player sees them as a list and can click one to see its answer again. Today the overlay only keeps the single last card, and only until a new question is asked.

Follow-up from testing (2026-11-10): "tắt đi mở lại hiển thị lịch sử và empty card để người dùng chọn lại câu hỏi gần nhất". Opening the overlay always starts on an empty box with this list. This replaces the 002 behaviour where reopening after Esc or the hotkey showed the last card again; that card is now the top entry of the list, one key press away.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See Recent Questions (Priority: P1)

The player asked "chế tạo spear", then "how to beat spider", then a few more. They open the overlay and, under the empty question box, see their recent questions, newest first.

**Why this priority**: It is the base of the feature; the other stories act on this list.

**Independent Test**: Ask 12 questions, open the overlay with an empty box, and check that exactly the last 10 are listed, newest first.

**Acceptance Scenarios**:

1. **Given** the player has asked 3 questions, **When** the question box is open and empty, **Then** the 3 questions are listed newest first.
2. **Given** the player has asked 12 questions, **When** the list is shown, **Then** it holds the 10 newest and the 2 oldest are gone.
3. **Given** the player types in the box, **When** the box is no longer empty, **Then** the list hides and the box works as today.
4. **Given** the player has asked nothing yet for this game, **When** the box is open, **Then** no list and no empty placeholder are shown.

---

### User Story 2 - Open a Past Answer (Priority: P1)

The player clicks "chế tạo spear" in the list and sees its answer card again.

**Why this priority**: It is why the list exists, and it decides whether the click costs a model call.

**Independent Test**: Ask a question, ask another, click the first one in the list, and check what the card shows and whether a model call is made.

**Acceptance Scenarios**:

1. **Given** a question in the list, **When** the player clicks it, **Then** its saved card appears at once and no model call is made.
2. **Given** a saved card is shown, **When** the player looks at it, **Then** it has an "Ask again" button and shows only how long ago it was answered, in English ("5 min. ago") whatever the card language.
3. **Given** a saved card is shown, **When** the player clicks "Ask again", **Then** the question is sent like a new question and its entry is replaced with the new answer.
4. **Given** a past card is shown, **When** the player pins it or clicks a follow-up, **Then** it behaves like any other card.

---

### User Story 3 - History Per Game (Priority: P2)

A player with several games sees only the current game's questions.

**Why this priority**: A DST question in another game's list is noise, but there is only one game today.

**Independent Test**: With two games in settings, ask questions in each and check each list holds only its own.

**Acceptance Scenarios**:

1. **Given** questions asked for game A, **When** the current game is B, **Then** game A's questions are not listed.

---

### Edge Cases

- The same question asked twice (ignoring case and surrounding spaces) appears once, moved to the top with the newer answer.
- A follow-up the player clicks counts as an asked question.
- A question that ended in an error, a timeout or a cancel is not added.
- A question longer than one line is shown cut to one line with an ellipsis; the click still uses the full question.
- A picture whose wiki data is gone after a re-sync: the card shows without that picture rather than failing.
- The history store is missing or unreadable: the overlay starts with an empty list and works as today.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The app MUST record each question that got an answer card, with its card, follow-ups and the time it was answered.
- **FR-002**: The app MUST keep at most 10 entries per game and drop the oldest when an 11th is added.
- **FR-003**: The app MUST keep history on disk, so it is still there after the app restarts.
- **FR-004**: The overlay MUST list the current game's entries, newest first, under the question box only while the box is empty, no request is running and no card is on screen.
- **FR-010**: Every time the overlay opens (after Esc, the hotkey or Dismiss), it MUST show an empty question box and the list, with no card.
- **FR-011**: The list MUST end with a "Clear history" button at its bottom left that empties the current game's history, on disk too.
- **FR-012**: A card opened from history MUST have a Back button at its top left that returns to the empty box and the list, with no model call.
- **FR-013**: Every card MUST put its actions in a bar at the top, as retro pixel icons whose name shows only as a tooltip on hover or keyboard focus: Back and the answer time on the left, Ask again, Pin and Dismiss on the right. (Follow-up from testing: "đưa cả hỏi lại, pin, dismiss lên đầu; dùng icon, hover mới hiển thị text; back ở left, icon khác ở right; icon gaming/retro".)
- **FR-005**: Clicking an entry MUST show its saved card without a model call, with the time it was answered and an "Ask again" button that sends the question as new and replaces the entry.
- **FR-006**: A repeated question MUST replace its older entry instead of adding a second one.
- **FR-007**: Questions that end in an error, timeout or cancel MUST NOT be recorded.
- **FR-008**: The list MUST be usable with the keyboard: arrow keys move through entries and Enter opens one, so the player does not need the mouse in game.
- **FR-009**: History MUST stay on the player's machine and MUST NOT be sent anywhere.

### Key Entities

- **History Entry**: one answered question. Holds the game, the question as typed, the answer card, its follow-ups and the time it was answered.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A past answer opened from the list appears in under 0.2 seconds.
- **SC-002**: Opening a past answer makes no model call; only "Ask again" does.
- **SC-003**: After opening the overlay, the newest answer opens with 2 key presses (Arrow Down, Enter), and any listed answer opens with 1 click.
- **SC-004**: With no history or a broken history store, the overlay behaves exactly as before this feature.
- **SC-005**: History from before an app restart is listed after it.

## Assumptions

- 10 entries: the top of the 5–10 the player asked for, still short enough to fit under the box without scrolling.
- A saved card shows the answer as it was; it does not change when the wiki is re-synced. Pictures are looked up again from the current wiki data instead of being saved, so the store stays small.
- No "delete entry" action in this version; the list rolls over on its own or is emptied with Clear history (FR-011).
- Opening an entry does not move it to the top; only a new answer (including "Ask again") does. If "Ask again" fails, the old entry stays as it was.
- No search or filter over history; 10 entries do not need it.
- The model sees no history; each question is still answered on its own (no chat memory).
