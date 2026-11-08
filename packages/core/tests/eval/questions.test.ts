import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { EvalQuestion } from '../../eval/metrics.js';

const questions = JSON.parse(
  fs.readFileSync(new URL('../../eval/retrieval-questions.json', import.meta.url), 'utf8'),
) as EvalQuestion[];

describe('retrieval-questions.json', () => {
  it('has at least 30 questions (SC-004)', () => {
    expect(questions.length).toBeGreaterThanOrEqual(30);
  });

  it('has unique kebab-case ids', () => {
    for (const q of questions) expect(q.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(new Set(questions.map(q => q.id)).size).toBe(questions.length);
  });

  it('has a valid query and at least one expected page per question', () => {
    for (const q of questions) {
      expect(q.query.trim().length).toBeGreaterThan(0);
      expect(q.query.length).toBeLessThanOrEqual(500);
      expect(q.expectedPages.length).toBeGreaterThan(0);
      for (const page of q.expectedPages) expect(page.trim()).toBe(page);
      if (q.tags) expect(q.tags.every(t => typeof t === 'string')).toBe(true);
    }
  });

  it('covers every required topic', () => {
    const tags = new Set(questions.flatMap(q => q.tags ?? []));
    for (const tag of ['crafting', 'mobs', 'bosses', 'seasons', 'characters', 'food', 'structures']) {
      expect(tags).toContain(tag);
    }
  });
});
