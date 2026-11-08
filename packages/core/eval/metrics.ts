// Pure retrieval metrics (research R9). Scoring is page-level: a page's rank is the rank of its first
// passage in the result list.

export interface EvalQuestion {
  id: string;
  query: string;
  expectedPages: string[];
  tags?: string[];
}

export interface QuestionResult {
  id: string;
  status: 'ok' | 'invalid';
  recallAtK: number;
  reciprocalRank: number;
  firstRelevantRank: number | null;
  topPages: string[];
}

export interface RunMetrics {
  recallAtK: number;
  mrr: number;
  validCount: number;
  invalidCount: number;
}

export interface EvalRun {
  label: string;
  createdAt: string;
  retriever: string;
  retrieverVersion: string;
  coreCommit: string;
  k: number;
  embeddingModel: string;
  dbSyncId: number;
  questionSetHash: string;
  metrics: RunMetrics;
  questions: QuestionResult[];
}

/** Page title → rank of its first passage. `titles` is the result list in rank order. */
export function pageRanks(titles: string[]): Map<string, number> {
  const ranks = new Map<string, number>();
  titles.forEach((title, i) => {
    if (!ranks.has(title)) ranks.set(title, i + 1);
  });
  return ranks;
}

/** |expected ∩ top-k pages| / |expected| */
export function recallAtK(ranks: Map<string, number>, expected: string[], k: number): number {
  return expected.filter(title => (ranks.get(title) ?? Infinity) <= k).length / expected.length;
}

function firstRelevantRank(ranks: Map<string, number>, expected: string[]): number | null {
  const found = expected.map(title => ranks.get(title)).filter(rank => rank !== undefined);
  return found.length > 0 ? Math.min(...found) : null;
}

/** 1 / rank of the first expected page, or 0 if none was found. */
export function reciprocalRank(ranks: Map<string, number>, expected: string[]): number {
  const rank = firstRelevantRank(ranks, expected);
  return rank === null ? 0 : 1 / rank;
}

export function evaluateQuestion(
  question: Pick<EvalQuestion, 'id' | 'expectedPages'>,
  resultTitles: string[],
  k: number,
  options: { invalid?: boolean } = {},
): QuestionResult {
  const ranks = pageRanks(resultTitles);
  const topPages = [...ranks.keys()];
  if (options.invalid) {
    return { id: question.id, status: 'invalid', recallAtK: 0, reciprocalRank: 0, firstRelevantRank: null, topPages };
  }
  return {
    id: question.id,
    status: 'ok',
    recallAtK: recallAtK(ranks, question.expectedPages, k),
    reciprocalRank: reciprocalRank(ranks, question.expectedPages),
    firstRelevantRank: firstRelevantRank(ranks, question.expectedPages),
    topPages,
  };
}

/** Means over valid questions; invalid ones are counted but left out. */
export function summarize(results: QuestionResult[]): RunMetrics {
  const valid = results.filter(r => r.status === 'ok');
  const mean = (values: number[]) => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);
  return {
    recallAtK: mean(valid.map(r => r.recallAtK)),
    mrr: mean(valid.map(r => r.reciprocalRank)),
    validCount: valid.length,
    invalidCount: results.length - valid.length,
  };
}

export interface RankChange {
  id: string;
  before: number | null;
  after: number | null;
}

export interface RunDiff {
  warnings: string[];
  recallAtK: { before: number; after: number; delta: number };
  mrr: { before: number; after: number; delta: number };
  improved: RankChange[];
  regressed: RankChange[];
  newlyInvalid: string[];
}

/** Compares two runs; questions are matched by id. A missing rank counts as worse than any rank. */
export function diffRuns(a: EvalRun, b: EvalRun): RunDiff {
  const warnings: string[] = [];
  if (a.questionSetHash !== b.questionSetHash) {
    warnings.push(`questionSetHash differs (${a.questionSetHash} vs ${b.questionSetHash}): questions are matched by id`);
  }
  if (a.k !== b.k) warnings.push(`k differs (${a.k} vs ${b.k})`);

  const before = new Map(a.questions.map(q => [q.id, q]));
  const improved: RankChange[] = [];
  const regressed: RankChange[] = [];
  const newlyInvalid: string[] = [];
  for (const q of b.questions) {
    const old = before.get(q.id);
    if (!old) continue;
    if (q.status === 'invalid') {
      if (old.status === 'ok') newlyInvalid.push(q.id);
      continue;
    }
    if (old.status === 'invalid') continue;
    const change = { id: q.id, before: old.firstRelevantRank, after: q.firstRelevantRank };
    const was = old.firstRelevantRank ?? Infinity;
    const now = q.firstRelevantRank ?? Infinity;
    if (now < was) improved.push(change);
    else if (now > was) regressed.push(change);
  }

  const delta = (x: number, y: number) => ({ before: x, after: y, delta: y - x });
  return {
    warnings,
    recallAtK: delta(a.metrics.recallAtK, b.metrics.recallAtK),
    mrr: delta(a.metrics.mrr, b.metrics.mrr),
    improved,
    regressed,
    newlyInvalid,
  };
}
