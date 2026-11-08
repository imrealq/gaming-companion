# Feature Specification: Local Wiki MCP Server

**Feature Branch**: `feat/local-wiki-mcp`

**Created**: 2026-11-07

**Status**: Draft

**Input**: User description: "Local MCP server of Gaming Companion v2, used with Claude Code so players can ask about Don't Starve Together. The server searches and reads wiki data on the local machine. Claude Code writes the answer and the server does not call an LLM."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Answer a Game Question in Claude Code (Priority: P1)

A player asks Claude Code about Don't Starve Together in English or Vietnamese. Claude Code finds relevant wiki content through the server, reads what it needs and writes the answer.

**Why this priority**: This is the only purpose of this feature.

**Independent Test**: Load fixture data, connect the server to an MCP client and confirm that search and page reading return the expected content without network access.

**Acceptance Scenarios**:

1. **Given** the wiki has been synced, **When** the host searches for "how to make boards", **Then** the server returns ranked passages with page title, section, excerpt and source link.
2. **Given** a search result, **When** the host requests that page, **Then** the server returns readable page content and its source link.
3. **Given** a player asks in Vietnamese, **When** the host reads the search capability description, **Then** the description tells it to send the query in the wiki's language.
4. **Given** no relevant content exists, **When** the host searches, **Then** the server returns an explicit no-results response.

---

### Edge Cases

- If no synced data exists, tools return a clear message that names the sync command.
- If local data is damaged or incompatible, tools report that a new sync is required and do not crash.
- If the search query is empty or too long, the tool returns a clear validation error.
- If a requested page does not exist, the tool returns not found and may suggest close title matches.
- If retrieval results are degraded, the tool response says so.
- If a page has very long content, responses stay within a documented size limit and indicate that more content is available.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST run locally as an MCP server that Claude Code can start and use.
- **FR-002**: System MUST provide a search capability backed by the shared retrieval contract.
- **FR-003**: System MUST provide a capability that reads a wiki page by title.
- **FR-004**: The search capability description MUST tell the host to send queries in the wiki's language and to answer only from returned wiki content.
- **FR-005**: System MUST NOT call an LLM and MUST NOT require an LLM API key.
- **FR-006**: System MUST NOT depend on the companion app.
- **FR-007**: Default automated tests MUST run without network access, a real LLM or a real embedding service.
- **FR-008**: First-release scope MUST be limited to one host (Claude Code), one transport (local stdio) and one game.

### Key Entities

- **Search Tool Response**: Ranked passages or a no-results response, plus degraded status when applicable.
- **Page Tool Response**: Page content, source link and whether more content is available.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A player can connect the server to Claude Code in under 5 minutes using the project documentation.
- **SC-002**: Protocol tests confirm correct results for search, page reading, no results, missing data and invalid input.
- **SC-003**: Replacing the retrieval implementation changes no code in this feature.
- **SC-004**: The default automated test suite passes with networking disabled.

## Assumptions

- Shared Wiki Core public contracts and a test retrieval implementation exist before this feature starts.
- The player has Claude Code and uses it on the machine where the data is stored.
- Wiki sync is provided by Shared Wiki Core.
- Answer quality for this feature is not evaluated by the project because Claude Code writes the answers.
- Out of scope: claude.ai web, ChatGPT, MCP Apps and action cards, remote transport, multiple games and answer evaluation.
