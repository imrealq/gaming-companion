// contracts/evaluation-cli.md: run the app's answer loop over the question set, judge, save, compare.
import fs from 'node:fs';
import path from 'node:path';
import type { WikiCore } from '@gaming-companion/core';
import { z } from 'zod';
import { runAnswerLoop } from '../src/answer/answer-loop.js';
import { stripMarks } from '../src/answer/card-names.js';
import type { AnswerOutcome, Passage } from '../src/answer/types.js';
import type { ModelProvider } from '../src/model/provider.js';
import type { Judge } from './judge.js';

const REQUEST_TIMEOUT_MS = 40_000;

export const EvalQuestion = z.object({
  id: z.string().min(1),
  question: z.string().min(1),
  expectedType: z.enum(['craft', 'mob', 'generic']),
  answerable: z.boolean(),
  notes: z.string().optional(),
});
export type EvalQuestion = z.infer<typeof EvalQuestion>;

export function parseQuestions(json: unknown): EvalQuestion[] {
  const questions = z.array(EvalQuestion).parse(json);
  const ids = new Set(questions.map(q => q.id));
  if (ids.size !== questions.length) throw new Error('Question ids must be unique.');
  return questions;
}

export interface EvalResult {
  questionId: string;
  outcome: AnswerOutcome;
  cardType: 'craft' | 'mob' | 'generic' | null;
  typeMatches: boolean;
  validWithoutFallback: boolean;
  grounded: boolean | null;
  groundedReason: string | null;
  notFoundCorrect: boolean | null;
  durationMs: number;
}

export interface EvalTotals {
  validCardRate: number;
  groundedRate: number;
  notFoundCorrect: number;
  typeMatchRate: number;
  durationMs: { p50: number; p95: number };
}

export interface EvalRun {
  runId: string;
  startedAt: string;
  answerModel: string;
  judgeModel: string;
  promptVersion: string;
  retrievalVersion: string;
  results: EvalResult[];
  totals: EvalTotals;
}

export interface RunEvalOptions {
  provider: ModelProvider;
  answerModel: string;
  judgeModel: string;
  judge: Judge;
  core: Pick<WikiCore, 'retriever' | 'pages'>;
  prompt: { text: string; version: string };
  questions: EvalQuestion[];
  retrievalVersion: string;
  outDir: string;
}

const formatPassages = (passages: Passage[]) =>
  passages.map(p => `[${p.section ? `${p.title} › ${p.section}` : p.title}] ${p.excerpt} (${p.url})`).join('\n\n');

const rate = (hits: number, total: number) => (total === 0 ? 0 : hits / total);

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)]!;
}

async function evaluateOne(q: EvalQuestion, o: RunEvalOptions): Promise<EvalResult> {
  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let attempt;
  try {
    attempt = await runAnswerLoop({ model: o.provider.chatModel(o.answerModel), core: o.core, prompt: o.prompt, question: q.question, signal: controller.signal });
  }
  catch {
    attempt = undefined;
  }
  finally {
    clearTimeout(timer);
  }
  const durationMs = Date.now() - started;

  if (!attempt) {
    return {
      questionId: q.id, outcome: 'error', cardType: null, typeMatches: false, validWithoutFallback: false,
      grounded: q.answerable ? false : null, groundedReason: q.answerable ? 'no card: the request failed' : null,
      notFoundCorrect: q.answerable ? null : false, durationMs,
    };
  }

  const { card, outcome } = attempt;
  const validWithoutFallback = outcome === 'card' || outcome === 'card_after_retry';
  let grounded: boolean | null = null;
  let groundedReason: string | null = null;
  if (q.answerable && validWithoutFallback) {
    ({ grounded, reason: groundedReason } = await o.judge({ context: formatPassages(attempt.passagesUsed), outputs: stripMarks(JSON.stringify(card)) }));
  }
  else if (q.answerable) {
    grounded = false;
    groundedReason = 'no valid card: the fallback was used';
  }

  return {
    questionId: q.id, outcome, cardType: card.type, typeMatches: card.type === q.expectedType, validWithoutFallback,
    grounded, groundedReason,
    notFoundCorrect: q.answerable ? null : card.type === 'generic' && card.notFound,
    durationMs,
  };
}

export async function runEval(o: RunEvalOptions): Promise<{ run: EvalRun; file: string }> {
  if (o.judgeModel === o.answerModel) {
    throw new Error(`The judge model must differ from the answer model (both are "${o.answerModel}").`);
  }
  const startedAt = new Date().toISOString();
  const results: EvalResult[] = [];
  for (const q of o.questions) results.push(await evaluateOne(q, o));

  const answerable = results.filter(r => r.grounded !== null);
  const unanswerable = results.filter(r => r.notFoundCorrect !== null);
  const durations = results.map(r => r.durationMs).sort((a, b) => a - b);
  const totals: EvalTotals = {
    validCardRate: rate(results.filter(r => r.validWithoutFallback).length, results.length),
    groundedRate: rate(answerable.filter(r => r.grounded).length, answerable.length),
    notFoundCorrect: rate(unanswerable.filter(r => r.notFoundCorrect).length, unanswerable.length),
    typeMatchRate: rate(results.filter(r => r.typeMatches).length, results.length),
    durationMs: { p50: percentile(durations, 50), p95: percentile(durations, 95) },
  };

  const stamp = startedAt.replace(/:/g, '-');
  const modelSlug = o.answerModel.replace(/[:/]/g, '-');
  const run: EvalRun = {
    runId: `${stamp}-${modelSlug}`, startedAt, answerModel: o.answerModel, judgeModel: o.judgeModel,
    promptVersion: o.prompt.version, retrievalVersion: o.retrievalVersion, results, totals,
  };
  fs.mkdirSync(o.outDir, { recursive: true });
  const file = path.join(o.outDir, `${run.runId}.json`);
  fs.writeFileSync(file, `${JSON.stringify(run, null, 2)}\n`);
  return { run, file };
}

const COMPARED = ['validWithoutFallback', 'grounded', 'notFoundCorrect', 'typeMatches'] as const;
const TOTALS = ['validCardRate', 'groundedRate', 'notFoundCorrect', 'typeMatchRate'] as const;

export interface RunComparison {
  notes: string[];
  changes: { questionId: string; field: (typeof COMPARED)[number]; before: boolean | null; after: boolean | null }[];
  totals: Record<(typeof TOTALS)[number], { before: number; after: number; delta: number }>;
}

export function compare(a: EvalRun, b: EvalRun): RunComparison {
  const notes = (['answerModel', 'promptVersion', 'retrievalVersion'] as const)
    .filter(k => a[k] !== b[k])
    .map(k => `${k} differs: ${a[k]} → ${b[k]}`);

  const before = new Map(a.results.map(r => [r.questionId, r]));
  const changes: RunComparison['changes'] = [];
  for (const r of b.results) {
    const old = before.get(r.questionId);
    if (!old) continue;
    for (const field of COMPARED) {
      if (old[field] !== r[field]) changes.push({ questionId: r.questionId, field, before: old[field], after: r[field] });
    }
  }

  const totals = Object.fromEntries(TOTALS.map(k => [k, { before: a.totals[k], after: b.totals[k], delta: b.totals[k] - a.totals[k] }])) as RunComparison['totals'];
  return { notes, changes, totals };
}
