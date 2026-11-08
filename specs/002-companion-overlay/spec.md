# Feature Specification: Companion Overlay App

**Feature Branch**: `feat/companion-overlay`

**Created**: 2026-11-07

**Status**: Draft

**Input**: User description: "A separate app that uses its own LLM through Ollama Cloud, is evaluated for hallucination, and has an interface like `imrealq/4fun-gaming-companion`."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Ask from an In-Game Overlay (Priority: P1)

A player presses a global hotkey while playing, types a question and receives an action card over the game without alt-tabbing.

**Why this priority**: This is the main experience that sets the app apart from a chat window.

**Independent Test**: Run the app with a fake model and fixture wiki, then ask a question and confirm that the expected card appears.

**Acceptance Scenarios**:

1. **Given** the overlay is hidden, **When** the player presses the hotkey, **Then** the question box appears and receives keyboard focus.
2. **Given** the question box is open, **When** the player presses Esc or the hotkey, **Then** the overlay hides and focus returns to the previous application.
3. **Given** the player submits a question, **When** the app is working, **Then** a processing state appears immediately.
4. **Given** a card is displayed, **When** the player clicks into the game, **Then** the card stays visible and the game receives input.
5. **Given** a pinned card, **When** the player dismisses it, **Then** the card disappears and the overlay hides.

---

### User Story 2 - Receive Wiki-Based Action Cards (Priority: P1)

The app finds relevant wiki content, generates a structured answer in the question's language, and shows a craft, mob or generic card.

**Why this priority**: Structured, accurate answers are what make the overlay useful during play.

**Independent Test**: Use a scripted fake model with fixture retrieval and confirm each card type, retry path and fallback.

**Acceptance Scenarios**:

1. **Given** a crafting question, **When** an answer is generated, **Then** the craft card shows item, station, direct ingredients, raw materials and short steps.
2. **Given** a creature question, **When** an answer is generated, **Then** the mob card shows health, damage, tactics and drops.
3. **Given** another question type, **When** an answer is generated, **Then** the generic card shows a title and short points.
4. **Given** a Vietnamese question, **When** the app searches, **Then** it uses a query in the wiki's language and answers in Vietnamese.
5. **Given** the model returns an invalid card, **When** validation fails, **Then** the app retries once and otherwise shows a safe fallback card.
6. **Given** the wiki does not contain the answer, **When** the app responds, **Then** it says that the answer was not found.

---

### User Story 3 - Configure Ollama Cloud (Priority: P1)

On first use, the player provides an Ollama Cloud API key and the app confirms that it can be used.

**Why this priority**: The app cannot answer without access to its model provider.

**Independent Test**: Use a fake provider to confirm valid key, invalid key, saved key and replaced key behavior.

**Acceptance Scenarios**:

1. **Given** no API key is configured, **When** the app opens, **Then** it shows the API key setup and explains that questions and wiki excerpts are sent to Ollama Cloud.
2. **Given** a valid key, **When** it is saved, **Then** later app launches do not ask for it again.
3. **Given** an invalid or out-of-credit key, **When** a request fails, **Then** the app explains the problem and lets the player replace the key or retry.

---

### User Story 4 - Evaluate Answer Quality (Priority: P2)

The maintainer runs an answer evaluation set to detect hallucination and compare prompt or model changes.

**Why this priority**: Results directly affect player trust, but the app can be built with fake models first.

**Independent Test**: Run the evaluation with a fake answer model and fake judge, then confirm scoring, saved results and comparison.

**Acceptance Scenarios**:

1. **Given** answerable questions, **When** evaluation runs, **Then** each answer is scored for groundedness against the wiki passages used.
2. **Given** questions the wiki cannot answer, **When** evaluation runs, **Then** the report shows whether the app correctly said that the answer was not found.
3. **Given** two saved runs, **When** the maintainer compares them, **Then** the report shows changes per question and overall.

---

### User Story 5 - Follow Up from a Card (Priority: P3)

A card offers up to two follow-up questions based on its content, and selecting one asks it without typing.

**Why this priority**: It keeps players in the overlay, but cards remain useful without it.

**Independent Test**: Render fixture cards and confirm suggestions and resulting questions.

**Acceptance Scenarios**:

1. **Given** a craft card with a raw material, **When** the card is shown, **Then** it may suggest where to find that material.
2. **Given** a suggestion, **When** the player selects it, **Then** it is submitted as a new question.

---

### Edge Cases

- If wiki data is missing, the app shows the sync command instead of attempting an answer.
- If the network fails or a request exceeds 40 seconds, the card shows a short error and retry action.
- If the global hotkey is already in use, the app stays open and tells the player how to change it.
- If the player asks a new question while one is running, the older request is cancelled or its result is ignored.
- If tool use reaches its limit, the app answers from gathered content or says the answer was not found.
- If retrieved content conflicts, the answer does not invent a merged fact.
- If numeric card values are missing from the wiki, they are shown as unknown instead of guessed.

## Requirements *(mandatory)*

### Functional Requirements

**Overlay**

- **FR-001**: The app MUST open and close its question box with a configurable global hotkey.
- **FR-002**: The app MUST appear over the game without requiring alt-tab in borderless or windowed mode.
- **FR-003**: Pinned cards MUST stay visible while the game receives input.
- **FR-004**: The app MUST show processing, success, error and retry states.

**Answers and cards**

- **FR-005**: The app MUST use the shared retrieval contract from Shared Wiki Core.
- **FR-006**: Every completed answer MUST be a valid craft, mob or generic card.
- **FR-007**: Card text MUST use the question's language, and craft cards MUST reduce ingredients to raw materials when the wiki supports it.
- **FR-008**: The app MUST validate each card, retry once on invalid output, then show a safe fallback.
- **FR-009**: The app MUST answer from retrieved wiki content and MUST NOT invent missing facts.

**Model provider**

- **FR-010**: Ollama Cloud MUST be the first model provider, through a replaceable provider interface.
- **FR-011**: The app MUST use the player's API key, store it securely and never log it.
- **FR-012**: The app MUST disclose that questions and wiki excerpts are sent to Ollama Cloud.
- **FR-013**: The model MUST be configurable without code changes.

**Answer evaluation**

- **FR-014**: The project MUST include answer evaluation questions, including questions the wiki cannot answer.
- **FR-015**: Evaluation MUST score groundedness against the passages used for each answer.
- **FR-016**: Evaluation runs MUST save the model, prompt version, retrieval version, per-question scores and totals.
- **FR-017**: The judge model MUST differ from the answer model in a recorded evaluation.
- **FR-018**: Evaluations using real models MUST be separate from default automated tests.

### Key Entities

- **Action Card**: A validated craft, mob or generic answer.
- **Model Configuration**: The provider, model and reference to the stored API key.
- **Answer Attempt**: The question, passages used, generated card and outcome.
- **Answer Evaluation Question**: A question with its expected answer type, including not-found cases.
- **Answer Evaluation Run**: Scores and configuration for one app version.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A player can complete 5 questions in a row while the game stays in the foreground, with no alt-tab.
- **SC-002**: Processing feedback appears within 200 ms of submitting a question.
- **SC-003**: At least 90% of evaluation questions produce a valid card without using the fallback.
- **SC-004**: The answer evaluation set contains at least 10 answerable questions and 5 unanswerable questions.
- **SC-005**: At least 9 of every 10 answerable evaluation questions pass groundedness.
- **SC-006**: All 5 unanswerable evaluation questions are reported as not found.
- **SC-007**: The player can complete first-time API key setup in under 2 minutes.

## Assumptions

- Shared Wiki Core public contracts and a test retrieval implementation exist before this feature starts.
- The player has an Ollama Cloud account and can pay for usage if required. Current pricing shows pay-per-token usage. Evaluation runs also consume usage.
- Ollama Cloud model support for reliable tool use is confirmed during planning.
- The first release targets the maintainer's operating system. Installers for other systems may follow.
- Wiki sync stays a command in this release. In-app game selection and sync screens are out of scope.
- Exclusive fullscreen games may not support the overlay.
- Out of scope: voice input, disambiguation cards, question history, answer cache, automatic game detection, multiple games and OpenRouter.
- This feature adapts the interface, card types and behavior of `imrealq/4fun-gaming-companion` where they fit this specification.
