import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import type { EvalQuestion } from '../../eval/metrics.js';
import { createWikiCore } from '../core.js';

// pnpm bench:search  (contracts/cli.md, SC-001): 200 queries against the synced DB.

const TOTAL = 200;
const LIMIT_MS = 2000;

const questions = JSON.parse(
  fs.readFileSync(new URL('../../eval/retrieval-questions.json', import.meta.url), 'utf8'),
) as EvalQuestion[];
const variants = [(q: string) => q, (q: string) => `${q} in dst`, (q: string) => q.toUpperCase(), (q: string) => `${q}?`];
const queries = Array.from({ length: TOTAL }, (_, i) =>
  variants[Math.floor(i / questions.length) % variants.length]!(questions[i % questions.length]!.query));

const core = createWikiCore();
const timings: number[] = [];
for (const query of queries) {
  const start = performance.now();
  await core.retriever.search(query, { k: 5 });
  timings.push(performance.now() - start);
}
console.log(`retriever=${core.retriever.version} queries=${timings.length}`);
core.close();

timings.sort((a, b) => a - b);
const percentile = (p: number) => timings[Math.min(timings.length - 1, Math.ceil(p * timings.length) - 1)]!;
const under = timings.filter(ms => ms < LIMIT_MS).length / timings.length;
console.log(`p50 ${percentile(0.5).toFixed(1)} ms   p95 ${percentile(0.95).toFixed(1)} ms   under 2 s ${(under * 100).toFixed(1)}%`);
