# Feature Specification: Hybrid Retrieval

**Feature Branch**: `feat/hybrid-retrieval`

**Created**: 2026-11-09

**Status**: Draft

**Input**: Moved from 001 (Shared Wiki Core) so that 001 could merge with the fixture retriever: "The maintainer writes retrieval and ranking logic that combines keyword and meaning-based matching, and it replaces the test implementation as the default."

**Depends on**: [001-shared-wiki-core](../001-shared-wiki-core/spec.md), merged. It provides the synced wiki with keyword and vector indexes, the retrieval contract and its contract tests, the `MaintainerRetriever` stub, and the evaluation harness with the `baseline-fixture` run.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Find Relevant Passages for Natural Questions (Priority: P1)

A player asks a question in their own words, and search returns the wiki passages that answer it, best first. This replaces the fixture retriever, which only returns passages that contain every word of the query, in storage order.

**Why this priority**: The app (002) and the MCP server (003) answer only from the passages search returns, so answer quality depends on it.

**Independent Test**: Run the 001 contract suite and the retrieval evaluation against the maintainer retriever, then compare the run with `baseline-fixture`.

**Acceptance Scenarios**:

1. **Given** a fully synced wiki with vectors, **When** a caller searches with a question worded differently from the wiki text, **Then** the page that answers it is among the top results.
2. **Given** the maintainer retriever is the default, **When** 002 and 003 search, **Then** they need no code changes.
3. **Given** a new retrieval version, **When** the maintainer runs evaluation, **Then** the run can be compared with earlier runs.

---

### User Story 2 - Keep Working Without Meaning-Based Search (Priority: P2)

If the local embedding model is not running or not pulled, search still returns keyword results and says that they are degraded.

**Why this priority**: Ollama may be stopped while the player is in game; reading and keyword search must still work offline.

**Independent Test**: Run search with an unavailable embedder and confirm that results come back with `degraded: true`.

**Acceptance Scenarios**:

1. **Given** the embedder is unavailable, **When** a caller searches, **Then** it receives keyword results with `degraded: true`.
2. **Given** no network access, **When** a caller searches, **Then** keyword search still works.

---

### Edge Cases

- The edge cases in 001's contract (no data, incompatible data, invalid query) behave the same as with the fixture retriever.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001** (was 001 FR-008): Search MUST combine keyword matching and meaning-based matching.
- **FR-002**: When meaning-based search is unavailable, search MUST return keyword results marked as degraded.
- **FR-003** (001 FR-009): Keyword retrieval, meaning-based retrieval, result fusion and ranking logic MUST be maintainer-owned. Agents MUST NOT implement them (Constitution III).
- **FR-004**: The maintainer retriever MUST become the core's default retriever, with no change to callers.
- **FR-005** (001 FR-011): Keyword search MUST work without internet access after sync.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001** (was 001 SC-005): The first maintainer-written retrieval version reaches recall@5 of at least 0.80 and MRR of at least 0.60. If not, the result is recorded and used to decide whether reranking is justified.
- **SC-002** (001 SC-001): On the reference machine, 95% of searches with the maintainer retriever over the fully synced wiki return within 2 seconds.
- **SC-003**: All 001 contract tests (C1–C12) pass for the maintainer retriever.

## Assumptions

- The design follows 001: [contracts/retrieval.md](../001-shared-wiki-core/contracts/retrieval.md), [data-model.md](../001-shared-wiki-core/data-model.md) and [research.md](../001-shared-wiki-core/research.md) (R5 embeddings, R8 contract shape). Constitution II requires RRF and no reranking.
- Vectors come from `pnpm sync` with `nomic-embed-text`. On the reference machine the first embedding pass takes about 95 minutes for 22,427 passages (001 research R5).
- SC-001 and SC-002 are starting targets and may change with a documented reason.
- Out of scope: reranking.
