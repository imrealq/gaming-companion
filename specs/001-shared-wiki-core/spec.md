# Feature Specification: Shared Wiki Core

**Feature Branch**: `feat/shared-wiki-core`

**Created**: 2026-11-07

**Status**: Draft

**Input**: User description: "Build the parts shared by the companion app and MCP server first: local wiki data, manual sync, retrieval, and retrieval evaluation. The maintainer writes retrieval and ranking logic."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Sync Wiki Data Manually (Priority: P1)

The maintainer runs one command that downloads the Don't Starve Together wiki, prepares it for keyword and meaning-based search, and reports the outcome.

**Why this priority**: Both delivery surfaces need the same local data.

**Independent Test**: Run sync against a fixture wiki source and confirm that pages become searchable, unchanged pages are skipped on the next run, and interrupted runs can continue.

**Acceptance Scenarios**:

1. **Given** no local wiki data, **When** the maintainer runs sync, **Then** wiki content becomes searchable and the command reports pages added, updated, removed and failed.
2. **Given** a completed sync, **When** the maintainer runs sync again, **Then** only new, changed or removed pages are processed.
3. **Given** a sync is interrupted, **When** the maintainer runs it again, **Then** it continues without duplicating content and the previous complete data stays usable.

---

### User Story 2 - Provide a Stable Retrieval Contract (Priority: P1)

The app and MCP server call one retrieval contract. A test implementation is available immediately, and the maintainer later replaces it with their own retrieval and ranking logic.

**Why this priority**: This contract allows the app and MCP server to be developed concurrently while maintainer-owned logic is still in progress.

**Independent Test**: Run contract tests against the test implementation, then replace it with another implementation and confirm that callers do not change.

**Acceptance Scenarios**:

1. **Given** indexed fixture data, **When** a caller searches, **Then** it receives ranked passages with page title, section, excerpt and source link.
2. **Given** a page title, **When** a caller requests that page, **Then** it receives readable page content and its source link.
3. **Given** a new retrieval implementation, **When** it is configured, **Then** callers need no code changes.

---

### User Story 3 - Measure Retrieval Quality (Priority: P2)

The maintainer runs an evaluation set and compares results between retrieval versions.

**Why this priority**: Measurement makes ranking work safe and shows whether reranking is needed.

**Independent Test**: Run evaluation against fixture data and confirm that metrics match hand-calculated values.

**Acceptance Scenarios**:

1. **Given** a retrieval implementation, **When** the maintainer runs evaluation, **Then** the report shows recall@k and MRR overall and per question.
2. **Given** two saved evaluation runs, **When** the maintainer compares them, **Then** the report shows which metrics and questions changed.

---

### Edge Cases

- If no synced data exists, callers receive a clear error that names the sync command.
- If local data is damaged or incompatible, callers are told that a new sync is required.
- If the search query is empty or too long, it is rejected with a clear validation error.
- If a requested page does not exist, callers receive not found and may receive close title matches.
- If meaning-based search is unavailable, keyword search still works and results are marked as degraded.
- If the wiki source rate-limits or fails during sync, sync retries with backoff and reports failed pages.
- A redirect resolves to its target page. A page removed upstream leaves search after the next sync.
- If two sync commands run together, the second stops with a clear message.
- If an evaluation question refers to a missing page, the run reports it as invalid instead of a retrieval miss.

## Requirements *(mandatory)*

### Functional Requirements

**Wiki data and sync**

- **FR-001**: The maintainer MUST be able to start wiki sync with one command.
- **FR-002**: Sync MUST process only new, changed or removed pages after the first run.
- **FR-003**: Sync MUST be resumable and MUST NOT expose partial data as a complete sync.
- **FR-004**: Sync MUST report pages added, updated, removed and failed.
- **FR-005**: Stored data MUST include the source and synced time for each page.

**Retrieval contract**

- **FR-006**: The core MUST provide one contract for searching passages and one for reading pages.
- **FR-007**: Search results MUST include page title, section, excerpt, rank and source link.
- **FR-008**: Search MUST combine keyword matching and meaning-based matching.
- **FR-009**: Keyword retrieval, meaning-based retrieval, result fusion and ranking logic MUST be maintainer-owned.
- **FR-010**: The project MUST provide a test implementation before downstream features start.
- **FR-011**: Reading and keyword search MUST work without internet access after sync.

**Evaluation and tests**

- **FR-012**: The project MUST include a retrieval evaluation set with expected wiki pages.
- **FR-013**: Evaluation MUST report recall@k and MRR overall and per question.
- **FR-014**: Evaluation runs MUST be saved and comparable with earlier runs.
- **FR-015**: Default automated tests MUST run without network access or real models.

### Key Entities

- **Wiki Page**: A page with title, content, source link, revision and synced time.
- **Passage**: A searchable section of a Wiki Page.
- **Search Result**: A Passage returned for a query, with rank and source link.
- **Sync Run**: One execution of wiki sync, with status, page counts and failures.
- **Evaluation Question**: A query with its expected Wiki Pages.
- **Evaluation Run**: Metrics and per-question results for one retrieval version.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On the reference machine, 95% of searches over the fully synced wiki return within 2 seconds.
- **SC-002**: A repeated sync with no upstream changes re-processes 0 pages.
- **SC-003**: A sync interrupted at any point can be completed by rerunning the same command, with 0 duplicate pages or passages.
- **SC-004**: The retrieval evaluation set contains at least 30 questions.
- **SC-005**: The first maintainer-written retrieval version reaches recall@5 of at least 0.80 and MRR of at least 0.60. If not, the result is recorded and used to decide whether reranking is justified.
- **SC-006**: The default automated test suite passes with networking disabled.
- **SC-007**: Replacing the retrieval implementation changes no caller code.

## Assumptions

- The reference machine has 8 CPU cores, 14 GB RAM and no dedicated GPU. Sync duration is measured in this release.
- The first wiki source is one Don't Starve Together community wiki, chosen during planning. Reuse terms are reviewed during planning.
- The wiki's main language is English.
- Sync keeps only pages that apply to Don't Starve Together. Pages exclusive to other games (Don't Starve single-player, Shipwrecked, Hamlet) are skipped, and when a page has a DST version, the DST version is used. The selection rule is defined in the plan.
- SC-001, SC-004 and SC-005 are starting targets and may change with a documented reason.
- Out of scope: reranking, background workers or queues, multiple games and multiple wiki sources.
- This feature adapts ideas from `imrealq/4fun-gaming-companion`, including its wiki client, where they fit this specification.
