# Retrieval evaluation

Checks one thing: does search find the right wiki page? No LLM is involved.

## How it works

`retrieval-questions.json` holds 36 questions, each with the page that answers it:

```json
{ "id": "craft-boards", "query": "how to make boards", "expectedPages": ["Boards/DST"] }
```

Each query goes through the retriever. The pages of the top 5 passages are then compared with the expected page.

## Metrics

**recall@5**: is the right page in the top 5 results? A question scores 1 if it is and 0 if not, and the metric is the average. 0.25 means 9 of 36 questions found their page.

**MRR** (Mean Reciprocal Rank): how high is the right page? A question scores `1 / rank`, and the metric is the average.

| rank of the right page | score |
|------------------------|-------|
| 1 | 1 |
| 2 | 0.5 |
| 5 | 0.2 |
| not found | 0 |

Example: three questions with ranks 1, 2 and not found give (1 + 0.5 + 0) / 3 = 0.5.

A question whose expected page is missing from `wiki.db` is reported as invalid and left out of both averages.

## Run

From the repo root, after `pnpm sync`:

```bash
pnpm eval:retrieval --label <name>
pnpm eval:compare <runA.json> <runB.json>
```

Results and targets are in [runs/README.md](runs/README.md).
