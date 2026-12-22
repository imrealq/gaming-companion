# Answer evaluation

Checks the final answer card: is it valid, and does it say only what the wiki says?

## How it works

`questions.json` holds 17 questions in English and Vietnamese:

- 12 answerable, such as "How do I make a Log Suit?"
- 5 unanswerable, such as "Where do I find the Master Sword?", where the right answer is "not found"

Each question runs through the same answer loop as the app. Code checks the card, and a second model (the judge) compares it with the wiki passages the answer used.

## Metrics

| metric | question it answers | measured on | target |
|--------|---------------------|-------------|--------|
| `validCardRate` | Did the LLM return a valid card, without the fallback? | all questions | ≥ 90% |
| `groundedRate` | Is the card supported by the wiki passages? | answerable | ≥ 90% |
| `notFoundCorrect` | Did it say "not found" instead of making something up? | unanswerable | 100% |
| `typeMatchRate` | Is it the expected card type (craft, mob or generic)? | all questions | none |

Each run also records the p50 and p95 answer time.

**Grounded** example: if the passages say a Spear needs Twigs, listing Twigs is grounded. Adding where to collect them is not, unless the passages say so, even if it is true in the game.

The judge must be a different model from the one that answers, so a model never grades itself.

## Saved runs

Both runs use `gemma4:31b` for answers, `gpt-oss:120b` as the judge and the `fixture-1` retriever.

| prompt | valid | grounded | not found | type match |
|--------|-------|----------|-----------|------------|
| v1 | 100% | 42% (5 of 12) | 100% | 100% |
| v2 | 100% | 33% (4 of 12) | 100% | 100% |

One question apart on 12 is too small a gap to say which prompt is better.

## Run

From the repo root, after `pnpm sync`:

```bash
OLLAMA_API_KEY=... pnpm --filter @gaming-companion/companion eval run
pnpm --filter @gaming-companion/companion eval compare eval/runs/<a>.json eval/runs/<b>.json
```

Options are in the [companion README](../README.md#tests-and-evaluation).
