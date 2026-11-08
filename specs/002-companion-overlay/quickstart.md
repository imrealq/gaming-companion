# Quickstart: Validate the Companion Overlay

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

## Prerequisites

- Node 22 LTS, pnpm 11, and `pnpm install` run from the repo root.
- Shared Wiki Core merged, with its test retriever and fixture data (spec 001).
- For the manual and evaluation steps: synced DST wiki data, an Ollama Cloud API key, a running
  `gnome-keyring` session, and Don't Starve Together in borderless or windowed mode.
- Once the maintainer retriever is the default (001 T047): a local Ollama with `nomic-embed-text`
  for query embeddings. Without it, search still works but in degraded (keyword-only) mode.

## 1. Offline automated tests (no network, no real model)

```bash
pnpm --filter @gaming-companion/companion test      # Vitest, scripted model + core test retriever
pnpm lint && pnpm typecheck
```

Expected: all tests pass with networking disabled (for example with `unshare -rn pnpm --filter
@gaming-companion/companion test`). The tests cover:

| Area | Scenarios |
|------|-----------|
| Answer loop | US2 1–3 (each card type), 5 (retry once, then fallback), 6 (`notFound`), tool budget exhausted, plain-text reply, stale or aborted request |
| Card render | each card type, `null` values shown as "unknown", not-found style, follow-ups (US5) |
| Ask service | no wiki data → sync command, timeout at 40 s (fake timers), network, auth and no-credit errors |
| Settings | key saved encrypted, `basic_text` backend refused, key absent from logs and IPC, model override by env |
| Renderer state | `processing` is set before IPC is sent (SC-002) |
| Eval harness | totals, saved run file, judge-equals-answer refusal, compare output |

## 2. Spikes that must pass before the dependent tasks (research R2, R3)

```bash
OLLAMA_API_KEY=... pnpm --filter @gaming-companion/companion spike:tools   # S2: tool calls per default model
```

Expected: valid `emit_card` calls in at least 9 of 10 tries for the answer model, and a 401 for a
fake key. Record the results in research.md R3.

S1 is manual and uses the steps in section 3. Record the result in research.md R2.

## 3. Manual overlay check (US1, US3, SC-001, SC-007)

```bash
pnpm --filter @gaming-companion/companion start
```

1. First launch, with no key set: the key screen shows the Ollama Cloud disclosure. Paste a key and
   time it. Setup should take under 2 minutes, and the key state should become valid (US3 1, SC-007).
2. Restart the app. It should not ask for the key again (US3 2).
3. Start DST in borderless mode and focus the game. Press the hotkey: the question box appears with
   focus. Press Esc: the overlay hides and the game has focus again (US1 1–2).
4. Ask 5 questions in a row without alt-tab, for example "Làm Spear cần gì?", "Deerclops bao nhiêu
   máu?" and "How do I survive winter?". The processing state appears at once and each card renders
   (US1 3, SC-001).
5. Pin a card and click into the game. The game receives the click and the card stays visible
   (US1 4). Dismiss the card: it disappears and the overlay hides (US1 5).
6. Pick a follow-up on a craft card. It is asked as a new question (US5).
7. Replace the key with an invalid one and ask a question. The app explains the problem and offers
   to replace the key or retry (US3 3).
8. Start a second app that holds the same hotkey, then start the companion. It stays open and says
   how to change the hotkey.
9. Move the wiki data away and ask a question. The answer card shows the sync command.

## 4. Answer evaluation (US4, real models, costs Ollama usage)

```bash
OLLAMA_API_KEY=... pnpm --filter @gaming-companion/companion eval run
pnpm --filter @gaming-companion/companion eval compare eval/runs/<before>.json eval/runs/<after>.json
```

Expected: the run file records the models, prompt version and retrieval version. Targets are a valid
card rate of at least 0.90 (SC-003), a grounded rate of at least 0.90 on answerable questions
(SC-005) and 5 of 5 unanswerable questions marked not found (SC-006). Every prompt or model change
includes a before and after compare in its pull request (Constitution IV).
