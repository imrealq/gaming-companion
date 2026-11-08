import { describe, expect, it } from 'vitest';
import { diffRuns, type EvalRun, type QuestionResult } from '../../eval/metrics.js';

function question(id: string, firstRelevantRank: number | null, status: 'ok' | 'invalid' = 'ok'): QuestionResult {
  const rr = firstRelevantRank ? 1 / firstRelevantRank : 0;
  return { id, status, recallAtK: rr ? 1 : 0, reciprocalRank: rr, firstRelevantRank, topPages: [] };
}

function run(overrides: Partial<EvalRun>): EvalRun {
  return {
    label: 'x', createdAt: '2026-11-09T00:00:00Z', retriever: 'fixture', retrieverVersion: 'fixture-1',
    coreCommit: 'abc', k: 5, embeddingModel: 'nomic-embed-text', dbSyncId: 1, questionSetHash: 'h1',
    metrics: { recallAtK: 0.5, mrr: 0.4, validCount: 4, invalidCount: 0 }, questions: [],
    ...overrides,
  };
}

describe('diffRuns', () => {
  const before = run({
    metrics: { recallAtK: 0.5, mrr: 0.4, validCount: 4, invalidCount: 0 },
    questions: [question('a', 3), question('b', 1), question('c', null), question('d', 2), question('e', 4)],
  });
  const after = run({
    label: 'y',
    metrics: { recallAtK: 0.75, mrr: 0.55, validCount: 4, invalidCount: 1 },
    questions: [question('a', 1), question('b', 2), question('c', 4), question('d', 2), question('e', null, 'invalid')],
  });

  it('reports metric deltas', () => {
    const diff = diffRuns(before, after);
    expect(diff.recallAtK).toMatchObject({ before: 0.5, after: 0.75 });
    expect(diff.recallAtK.delta).toBeCloseTo(0.25);
    expect(diff.mrr.delta).toBeCloseTo(0.15);
  });

  it('lists improved, regressed and newly invalid questions by firstRelevantRank', () => {
    const diff = diffRuns(before, after);
    expect(diff.improved).toEqual([{ id: 'a', before: 3, after: 1 }, { id: 'c', before: null, after: 4 }]);
    expect(diff.regressed).toEqual([{ id: 'b', before: 1, after: 2 }]);
    expect(diff.newlyInvalid).toEqual(['e']);
    expect(diff.warnings).toEqual([]);
  });

  it('warns when the question set or k differ, and matches questions by id', () => {
    const diff = diffRuns(before, run({ questionSetHash: 'h2', k: 10, questions: [question('a', 2), question('z', 1)] }));
    expect(diff.warnings).toEqual([
      'questionSetHash differs (h1 vs h2): questions are matched by id',
      'k differs (5 vs 10)',
    ]);
    expect(diff.improved).toEqual([{ id: 'a', before: 3, after: 2 }]);
  });
});
