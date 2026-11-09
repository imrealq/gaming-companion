# Data Model: Companion Overlay App

**Feature**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Types are written as TypeScript-like shapes. The zod schema for cards is in
[contracts/action-card.md](./contracts/action-card.md). Passages come from Shared Wiki Core and are
not redefined here.

## Action Card

A validated answer. It is exactly one of three variants, chosen by `type` (FR-006).

| Variant | Fields | Rules |
|---------|--------|-------|
| `craft` | `item`, `station: string \| null`, `directIngredients[] {name, qty}`, `rawMaterials[] {name, qty, source}`, `steps[]` | `qty` is a positive integer. `steps` has 1 to 4 short entries. `rawMaterials` holds only base resources when the wiki gives sub-recipes (FR-007). If it does not, `rawMaterials` copies `directIngredients` with `source` set to unknown. |
| `mob` | `name`, `health: string \| null`, `damage: string \| null`, `tactics[]`, `drops[]` | `health` and `damage` are short texts (at most 60 characters), because DST values often depend on the target or the phase, for example "75 (player) / 150 (mobs)". `tactics` has 1 to 3 entries. `null` means the wiki gave no value, and the card shows "unknown". |
| `generic` | `title`, `points[]`, `notFound: boolean` | `points` has 1 to 3 entries. `notFound: true` means the wiki has no answer (US2 scenario 6). |

Every text field uses the question's language. Wiki proper nouns may keep their English spelling.

**Fallback card**: a `generic` card built by the app, never by the model, with `notFound: false`
and an explanation that a valid answer could not be produced. Its `outcome` is `fallback` (see Answer
Attempt).

## Follow-up Suggestion (US5)

Built from the card's own content without a model call. There are at most 2 per card.

- `craft`: "Where do I find {rawMaterial}?" for the first distinct raw materials.
- `mob`: "What is {drop} used for?" for the first distinct drops.
- `generic`: none.

The text uses the card's language. The app detects Vietnamese from the question text, and anything
else uses English. Selecting a suggestion submits it as a new question.

## Model Configuration

Stored in `settings.json` under Electron `userData`. It can be overridden by environment variables
for development and evaluation (FR-013).

| Field | Type | Default | Env override |
|-------|------|---------|--------------|
| `provider` | `"ollama-cloud"` | `"ollama-cloud"` | — |
| `answerModel` | string | `gemma4:31b` (spike S2, research R3) | `GC_ANSWER_MODEL` |
| `judgeModel` | string | `gpt-oss:120b` (spike S2, research R3) | `GC_JUDGE_MODEL` |
| `apiKeyCiphertext` | base64 string \| absent | absent | `OLLAMA_API_KEY` (plaintext, never written to disk) |
| `hotkey` | Electron accelerator | `CommandOrControl+Shift+Space` | — |
| `promptVersion` | string | the prompt file's version tag | — |

**Validation**: `answerModel` and `judgeModel` must be non-empty. `hotkey` must parse as an
accelerator. The API key itself is never returned to the renderer.

**Key state**: `missing` → `checking` → `valid` | `invalid` | `no_credit` | `unreachable`.
Only `valid` lets the app accept questions. `unreachable` keeps the saved key and offers a retry.

## Answer Attempt

One run of the answer loop. It is kept in memory for the overlay and saved by the evaluation
harness. It is never written to the app's logs with passage text or the key.

| Field | Type | Notes |
|-------|------|-------|
| `requestId` | string | Increases per question. Stale ids are dropped (research R8). |
| `question` | string | |
| `passagesUsed` | `Passage[]` | Every passage returned by `search_wiki` and `get_page`, in order and without duplicates. |
| `toolRounds` | number | At most 4. |
| `card` | `ActionCard` | |
| `outcome` | `"card"` \| `"card_after_retry"` \| `"fallback"` \| `"error"` | |
| `error` | `{ kind: "timeout" \| "network" \| "auth" \| "no_credit" \| "no_wiki_data" \| "cancelled", message }` \| absent | Only when `outcome = "error"`. |
| `durationMs` | number | |

**State transitions in the overlay**:

```text
hidden ──hotkey──▶ input ──submit──▶ processing ──card──▶ showing ──pin──▶ pinned
   ▲                 │                  │  ▲               │                │
   └──Esc/hotkey─────┘                  │  └──retry── error◀┘                │
   ▲                                    └──new submit: abort old, stay processing
   └───────────────────────────────dismiss / Esc──────────────────────────────┘
```

`processing` is shown within 200 ms of submitting (SC-002). The renderer switches state before it
sends the IPC request.

When Esc or the hotkey hides a card (`showing` or `pinned`), the hotkey reopens to `showing` with that
card and its question, without a new request. Dismiss drops the card, and so does hiding while a new
question is still `processing` (its request is aborted), so those reopen to `input`.

## Answer Evaluation Question

Kept in `apps/companion/eval/questions.json`.

| Field | Type | Notes |
|-------|------|-------|
| `id` | string | Stable and unique. |
| `question` | string | Vietnamese or English. |
| `expectedType` | `"craft"` \| `"mob"` \| `"generic"` | |
| `answerable` | boolean | `false` means the expected result is `notFound: true` (FR-014). |
| `notes` | string, optional | What a correct answer contains, for the maintainer. |

At least 10 answerable and 5 unanswerable questions (SC-004).

## Answer Evaluation Run

Saved as `apps/companion/eval/runs/<timestamp>-<answerModel>.json` (FR-016). `:` and `/` in the model
name are replaced by `-`, so `gpt-oss:120b` becomes `gpt-oss-120b`.

| Field | Notes |
|-------|-------|
| `runId`, `startedAt` | |
| `answerModel`, `judgeModel`, `promptVersion`, `retrievalVersion` | `retrievalVersion` is `core.retriever.version` from Shared Wiki Core. The run is refused if `judgeModel === answerModel` (FR-017). |
| `results[]` | `{ questionId, outcome, cardType, typeMatches, validWithoutFallback, grounded: boolean \| null, groundedReason, notFoundCorrect: boolean \| null, durationMs }` |
| `totals` | `validCardRate` (SC-003), `groundedRate` over answerable questions (SC-005), `notFoundCorrect` over unanswerable questions (SC-006), `typeMatchRate`, and `durationMs` `p50` and `p95` (recorded only; the spec sets no answer-time target) |

`compare(a, b)` returns per-question changes for each boolean field and the change in each total.
