# Gaming Companion v2 Constitution

Gaming Companion v2 answers video game questions from community wiki data through a shared local
core, a companion app and an MCP server.

## Core Principles

### I. Shared Core, Separate Delivery Surfaces

Wiki data, storage and retrieval MUST live in a shared core. The companion app and the MCP server
MUST use that core and MUST NOT depend on each other.

The MCP server MUST NOT call an LLM. Its host owns the conversation, LLM and tool orchestration.
The companion app owns its LLM calls through a replaceable model provider and MUST answer from
retrieved wiki content.

Rationale: both surfaces can improve from the same data and retrieval work, while keeping their
different LLM responsibilities clear.

### II. Local-First Retrieval

Wiki data, indexes and retrieval MUST run on the user's machine and live in one SQLite file per
game. Keyword search MUST use SQLite FTS5 and vector search MUST use `sqlite-vec`. Results MUST be
merged with Reciprocal Rank Fusion (RRF). Reranking MUST NOT be added until evaluation results show
that it is needed.

Rationale: a single-user tool should not need an additional database service.

### III. Maintainer-Authored Retrieval and Ranking

The maintainer writes BM25 query logic, vector search logic, fusion and ranking to learn how they
work. Agents MUST NOT implement these algorithms unless the maintainer explicitly asks for that
specific work. Agents MAY provide scaffolding, interfaces, storage plumbing, fixtures, tests and
evaluation tooling. Specs and task lists MUST mark this work as maintainer-owned.

Rationale: learning retrieval is a project goal, not only a means to ship the product.

### IV. Measured Quality

The project MUST keep a retrieval evaluation set with expected pages and MUST report recall@k and
MRR. Any change that can affect retrieval or ranking MUST include before and after results.

The companion app MUST keep an answer evaluation set that measures groundedness and correct
handling of questions the wiki cannot answer. Prompt or model changes for the app MUST include
before and after results. MCP answers written by a host are not evaluated by this project.

Rationale: search and answer quality cannot be judged reliably from a few manual questions.

### V. Replaceable Boundaries

Delivery surfaces, transports, model providers, wiki sources, embeddings, storage and retrieval MUST
be separated by narrow interfaces. Dependencies MUST point from delivery code toward core logic.
Boundaries MUST exist only where a change is already planned or a test needs a seam; speculative
options are forbidden.

Rationale: planned changes stay cheap without adding unused complexity.

### VI. Minimal LangChain Runtime

The shared core and MCP server MAY depend only on `@langchain/core`, `@langchain/textsplitters` and
`@langchain/ollama` from the LangChain ecosystem. Retrieval MUST be exposed through `BaseRetriever`.
The companion app MAY also use `langchain` and the integration for its model provider.
`@langchain/classic`, `@langchain/community` and `openevals` MUST remain limited to evaluation.

Rationale: LangChain supports learning and shared interfaces while each runtime carries only the
packages it uses.

### VII. Deterministic Offline Tests

Automated tests MUST NOT use the network, a real LLM or a real embedding service. Tests MUST use
fixtures or fake implementations. Evaluations that use real models MUST stay separate from the
default test command.

Rationale: tests need to be fast, repeatable and free to run.

## Technical Constraints

- Language: TypeScript.
- First supported MCP host: Claude Code, running the server locally over stdio.
- First model provider for the companion app: Ollama Cloud, using the user's API key.
- First supported game: Don't Starve Together.
- Wiki synchronization: a manually run command. Background workers and queues are out of scope
  until a spec adds them.
- Secrets MUST stay in environment variables, secure local storage or ignored local files and MUST
  NOT be committed or logged.

## Development Workflow

- Each feature starts with a Spec Kit specification.
- The shared core comes first. Its public contracts and test implementations MUST be merged before
  the companion app and MCP server depend on them. The app and server MAY then proceed concurrently.
- `AGENTS.md` defines the working style, branch, commit and pull request rules.
- A human reviewer merges every pull request.
- Reviews MUST check changes against these principles. Any exception MUST be justified in the plan's
  Complexity Tracking section.

## Governance

This constitution takes precedence over feature specs, plans and tasks. Amendments MUST be made by
pull request, explain the reason and update any affected project guidance.

Versions follow semantic versioning:

- MAJOR: removes or redefines a principle in an incompatible way.
- MINOR: adds a principle or section, or materially expands guidance.
- PATCH: clarifies wording without changing meaning.

**Version**: 1.0.0 | **Ratified**: 2026-11-07 | **Last Amended**: 2026-11-07
