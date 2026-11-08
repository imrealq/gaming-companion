# Contract: Answer Evaluation Commands

These commands use real models and the network. They are never part of `pnpm test` (FR-018,
Constitution VII).

```text
pnpm --filter @gaming-companion/companion eval run [--questions eval/questions.json] [--only <id,...>]
pnpm --filter @gaming-companion/companion eval compare <runA.json> <runB.json>
```

## `eval run`

- Reads the key from `OLLAMA_API_KEY`, and the models from `GC_ANSWER_MODEL` and `GC_JUDGE_MODEL`
  or the defaults.
- Exits with code 2 before any model call if the key is missing, the judge model equals the answer
  model, or the wiki data is missing.
- For each question, it runs the same answer loop as the app and records the Answer Attempt. Then:
  - For answerable questions, it judges groundedness of the card JSON against `passagesUsed` using
    `openevals` with the RAG groundedness prompt.
  - For unanswerable questions, `notFoundCorrect = card.type === "generic" && card.notFound`.
    No judge is used.
- Writes `eval/runs/<ISO timestamp>-<answerModel>.json` (see Answer Evaluation Run in
  [data-model.md](../data-model.md)), then prints the totals and the questions that failed.
- Exits with code 0 when the run completed. Exit codes do not depend on score thresholds. The
  maintainer reads SC-003, SC-005 and SC-006 from the report.

## `eval compare`

Prints a table with one row per question for the fields that changed (`validWithoutFallback`,
`grounded`, `notFoundCorrect`, `typeMatches`), then the change in each total. It also notes when the
two runs differ in `answerModel`, `promptVersion` or `retrievalVersion`.

## Offline tests of the harness

`pnpm test` runs the harness with a scripted answer model and a fake judge that returns fixed scores.
The tests check the totals, the saved file shape, the judge-equals-answer refusal and compare output.
