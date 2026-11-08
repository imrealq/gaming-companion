import { describe, expect, it } from 'vitest';
import {
  evaluateQuestion, pageRanks, recallAtK, reciprocalRank, summarize, type QuestionResult,
} from '../../eval/metrics.js';

describe('pageRanks', () => {
  it('gives each page the rank of its first passage', () => {
    expect([...pageRanks(['Boards', 'Log', 'Boards', 'Rope', 'Log'])]).toEqual([['Boards', 1], ['Log', 2], ['Rope', 4]]);
  });
});

describe('recallAtK', () => {
  const ranks = pageRanks(['A', 'B', 'A', 'C', 'D', 'E']);
  it('is |expected ∩ top-k pages| / |expected|', () => {
    expect(recallAtK(ranks, ['A'], 5)).toBe(1);
    expect(recallAtK(ranks, ['A', 'Z'], 5)).toBe(0.5);
    expect(recallAtK(ranks, ['C', 'D', 'E'], 5)).toBeCloseTo(2 / 3);
    expect(recallAtK(ranks, ['E'], 5)).toBe(0); // rank 6
    expect(recallAtK(ranks, ['E'], 6)).toBe(1);
  });
});

describe('reciprocalRank', () => {
  const ranks = pageRanks(['A', 'B', 'A', 'C']);
  it('is 1 / rank of the first expected page, else 0', () => {
    expect(reciprocalRank(ranks, ['A'])).toBe(1);
    expect(reciprocalRank(ranks, ['C', 'B'])).toBe(0.5);
    expect(reciprocalRank(ranks, ['C'])).toBe(0.25);
    expect(reciprocalRank(ranks, ['Z'])).toBe(0);
  });
});

describe('evaluateQuestion and summarize', () => {
  it('scores questions and leaves invalid ones out of the averages', () => {
    const results: QuestionResult[] = [
      evaluateQuestion({ id: 'q1', expectedPages: ['A'] }, ['B', 'A', 'C'], 5),
      evaluateQuestion({ id: 'q2', expectedPages: ['C', 'D'] }, ['C', 'E'], 5),
      evaluateQuestion({ id: 'q3', expectedPages: ['X'] }, ['A'], 5),
      evaluateQuestion({ id: 'q4', expectedPages: ['Gone'] }, ['A'], 5, { invalid: true }),
    ];
    expect(results[0]).toEqual({
      id: 'q1', status: 'ok', recallAtK: 1, reciprocalRank: 0.5, firstRelevantRank: 2, topPages: ['B', 'A', 'C'],
    });
    expect(results[1]).toMatchObject({ recallAtK: 0.5, reciprocalRank: 1, firstRelevantRank: 1 });
    expect(results[2]).toMatchObject({ recallAtK: 0, reciprocalRank: 0, firstRelevantRank: null });
    expect(results[3]).toMatchObject({ status: 'invalid', firstRelevantRank: null });

    const metrics = summarize(results);
    expect(metrics.validCount).toBe(3);
    expect(metrics.invalidCount).toBe(1);
    expect(metrics.recallAtK).toBeCloseTo((1 + 0.5 + 0) / 3);
    expect(metrics.mrr).toBeCloseTo((0.5 + 1 + 0) / 3);
  });

  it('returns zero metrics when no question is valid', () => {
    expect(summarize([])).toEqual({ recallAtK: 0, mrr: 0, validCount: 0, invalidCount: 0 });
  });
});
