import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AIMessage } from '@langchain/core/messages';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { compare, runEval, type EvalQuestion, type EvalRun } from '../../eval/harness.js';
import type { Judge } from '../../eval/judge.js';
import { createScriptedProvider } from '../../src/model/scripted.js';
import { createTestCore, type TestCore } from '../helpers/fake-core.js';
import { craftCard, emit, genericCard, mobCard, notFoundCard, search } from '../helpers/turns.js';

const prompt = { text: '# version: v9\nP', version: 'v9' };
const questions: EvalQuestion[] = [
  { id: 'a1', question: 'Làm Rope cần gì?', expectedType: 'craft', answerable: true },
  { id: 'a2', question: 'Deerclops bao nhiêu máu?', expectedType: 'mob', answerable: true },
  { id: 'a3', question: 'How do I survive winter?', expectedType: 'generic', answerable: true },
  { id: 'u1', question: 'How do I build a warp drive?', expectedType: 'generic', answerable: false },
  { id: 'u2', question: 'Where is the Master Sword?', expectedType: 'generic', answerable: false },
];

let t: TestCore;
let outDir: string;
beforeEach(() => {
  t = createTestCore();
  outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-eval-'));
});
afterEach(() => {
  t.cleanup();
  fs.rmSync(outDir, { recursive: true, force: true });
});

function setup() {
  const provider = createScriptedProvider([
    search('rope'), emit(craftCard), // a1: grounded
    search('deerclops'), emit(mobCard), // a2: judge says not grounded
    new AIMessage('plain text'), // a3: fallback
    emit(notFoundCard), // u1: correct
    emit(genericCard), // u2: wrong, notFound false
  ]);
  const judge = vi.fn<Judge>(({ outputs }) => Promise.resolve(
    outputs.includes('Deerclops') ? { grounded: false, reason: 'health not in context' } : { grounded: true, reason: 'ok' },
  ));
  const options = { provider, answerModel: 'gpt-oss:120b', judgeModel: 'judge-1', judge, core: t.core, prompt, questions, retrievalVersion: 'fixture-1', outDir };
  return { provider, judge, options };
}

describe('runEval', () => {
  it('scores each question and computes totals', async () => {
    const { judge, options } = setup();
    const { run } = await runEval(options);

    const byId = Object.fromEntries(run.results.map(r => [r.questionId, r]));
    expect(byId.a1).toMatchObject({ outcome: 'card', cardType: 'craft', typeMatches: true, validWithoutFallback: true, grounded: true, notFoundCorrect: null });
    expect(byId.a2).toMatchObject({ grounded: false, groundedReason: 'health not in context' });
    expect(byId.a3).toMatchObject({ outcome: 'fallback', validWithoutFallback: false, grounded: false, typeMatches: true });
    expect(byId.u1).toMatchObject({ notFoundCorrect: true, grounded: null });
    expect(byId.u2).toMatchObject({ notFoundCorrect: false });

    expect(run.totals.validCardRate).toBeCloseTo(4 / 5);
    expect(run.totals.groundedRate).toBeCloseTo(1 / 3);
    expect(run.totals.notFoundCorrect).toBeCloseTo(1 / 2);
    expect(run.totals.typeMatchRate).toBeCloseTo(5 / 5);

    // The judge only sees answerable questions with a card, with passages as context and the card as output.
    expect(judge).toHaveBeenCalledTimes(2);
    const first = judge.mock.calls[0]![0];
    expect(first.context).toContain('dontstarve.wiki.gg');
    expect(JSON.parse(first.outputs)).toEqual(craftCard);
  });

  it('shows the judge the card without [[ ]] marks (spec 006 FR-016)', async () => {
    const marked = { ...craftCard, steps: ['Hái 3 [[Cut Grass]]', 'Chế tạo [[Rope]] ở [[Science Machine]]'] };
    const provider = createScriptedProvider([search('rope'), emit(marked)]);
    const judge = vi.fn<Judge>(() => Promise.resolve({ grounded: true, reason: 'ok' }));
    await runEval({ ...setup().options, provider, judge, questions: questions.filter(q => q.id === 'a1') });
    expect(JSON.parse(judge.mock.calls[0]![0].outputs)).toEqual({ ...craftCard, steps: ['Hái 3 Cut Grass', 'Chế tạo Rope ở Science Machine'] });
  });

  it('saves a comparable run file', async () => {
    const { options } = setup();
    const { file } = await runEval(options);
    expect(path.dirname(file)).toBe(outDir);
    expect(path.basename(file)).toMatch(/^\d{4}-\d{2}-\d{2}T[\d-]+(\.\d+)?Z-gpt-oss-120b\.json$/);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as EvalRun;
    expect(saved).toMatchObject({ answerModel: 'gpt-oss:120b', judgeModel: 'judge-1', promptVersion: 'v9', retrievalVersion: 'fixture-1' });
    expect(saved.results).toHaveLength(5);
    expect(saved.totals.durationMs).toEqual({ p50: expect.any(Number) as number, p95: expect.any(Number) as number });
    expect(typeof saved.runId).toBe('string');
    expect(typeof saved.startedAt).toBe('string');
  });

  it('records the core retriever version as retrievalVersion (FR-016)', async () => {
    const { options } = setup();
    const { run } = await runEval({ ...options, retrievalVersion: t.core.retriever.version });
    expect(run.retrievalVersion).toBe(t.core.retriever.version);
    expect(run.retrievalVersion).toMatch(/^fixture-/);
  });

  it('refuses a judge equal to the answer model before any model call', async () => {
    const { provider, judge, options } = setup();
    await expect(runEval({ ...options, judgeModel: 'gpt-oss:120b' })).rejects.toThrow(/judge model must differ/i);
    expect(provider.calls).toHaveLength(0);
    expect(judge).not.toHaveBeenCalled();
  });

  it('records a model error as outcome error', async () => {
    const provider = createScriptedProvider([new TypeError('fetch failed')]);
    const { options } = setup();
    const { run } = await runEval({ ...options, provider, questions: [questions[0]!] });
    expect(run.results[0]).toMatchObject({ outcome: 'error', cardType: null, validWithoutFallback: false, grounded: false });
  });
});

describe('compare', () => {
  it('lists changed questions and totals, and flags config differences', async () => {
    const { options } = setup();
    const { run: a } = await runEval(options);
    const b: EvalRun = structuredClone(a);
    b.promptVersion = 'v10';
    b.results[1]!.grounded = true;
    b.totals.groundedRate = 2 / 3;

    const diff = compare(a, b);
    expect(diff.changes).toEqual([{ questionId: 'a2', field: 'grounded', before: false, after: true }]);
    expect(diff.totals.groundedRate).toEqual({ before: 1 / 3, after: 2 / 3, delta: 1 / 3 });
    expect(diff.notes).toEqual(['promptVersion differs: v9 → v10']);
  });
});
