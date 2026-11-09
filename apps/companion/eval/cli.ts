// Usage (contracts/evaluation-cli.md):
//   pnpm --filter @gaming-companion/companion eval run [--questions eval/questions.json] [--only <id,...>] [--prompt prompts/system.v1.txt]
//   pnpm --filter @gaming-companion/companion eval compare <runA.json> <runB.json>
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createWikiCore, WikiCoreError } from '@gaming-companion/core';
import { loadPrompt } from '../src/answer/prompt.js';
import { DEFAULTS } from '../src/main/settings.js';
import { createOllamaCloudProvider } from '../src/model/ollama-cloud.js';
import { compare, parseQuestions, runEval, type EvalRun } from './harness.js';
import { createGroundednessJudge } from './judge.js';

const here = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));
const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

async function evalRun(args: string[]): Promise<void> {
  const { values } = parseArgs({ args, options: { questions: { type: 'string' }, only: { type: 'string' }, prompt: { type: 'string' } } });
  const apiKey = process.env.OLLAMA_API_KEY;
  if (!apiKey) fail('Set OLLAMA_API_KEY to run the evaluation.');
  const answerModel = process.env.GC_ANSWER_MODEL || DEFAULTS.answerModel;
  const judgeModel = process.env.GC_JUDGE_MODEL || DEFAULTS.judgeModel;
  if (answerModel === judgeModel) fail(`The judge model must differ from the answer model (both are "${answerModel}").`);

  let questions = parseQuestions(JSON.parse(fs.readFileSync(values.questions ?? here('questions.json'), 'utf8')));
  if (values.only) {
    const only = new Set(values.only.split(','));
    questions = questions.filter(q => only.has(q.id));
  }

  const core = createWikiCore();
  try {
    await core.pages.getPage('Wilson');
  }
  catch (err) {
    if (err instanceof WikiCoreError && err.code !== 'invalid_query') fail(err.message);
    throw err;
  }

  const provider = createOllamaCloudProvider(apiKey);
  const { run, file } = await runEval({
    provider, answerModel, judgeModel,
    judge: createGroundednessJudge(provider.chatModel(judgeModel)),
    core, prompt: loadPrompt(values.prompt ?? here('../prompts/system.v2.txt')), questions,
    retrievalVersion: core.retriever.version, outDir: here('runs'),
  });
  core.close();

  const t = run.totals;
  console.log(`Saved ${file}`);
  console.log(`answer ${run.answerModel}, judge ${run.judgeModel}, prompt ${run.promptVersion}, retrieval ${run.retrievalVersion}`);
  console.log(`valid cards without fallback ${pct(t.validCardRate)} (SC-003 ≥ 90%)`);
  console.log(`grounded ${pct(t.groundedRate)} of answerable (SC-005 ≥ 90%)`);
  console.log(`not found correct ${pct(t.notFoundCorrect)} of unanswerable (SC-006 = 100%)`);
  console.log(`type match ${pct(t.typeMatchRate)}, duration p50 ${t.durationMs.p50} ms, p95 ${t.durationMs.p95} ms`);
  const failed = run.results.filter(r => !r.validWithoutFallback || r.grounded === false || r.notFoundCorrect === false);
  for (const r of failed) {
    console.log(`  FAIL ${r.questionId}: outcome ${r.outcome}, grounded ${String(r.grounded)}, notFound ${String(r.notFoundCorrect)}${r.groundedReason ? ` (${r.groundedReason})` : ''}`);
  }
}

function evalCompare(args: string[]): void {
  const [a, b] = args;
  if (!a || !b) fail('Usage: eval compare <runA.json> <runB.json>');
  const read = (f: string) => JSON.parse(fs.readFileSync(f, 'utf8')) as EvalRun;
  const diff = compare(read(a), read(b));
  for (const note of diff.notes) console.log(`NOTE ${note}`);
  if (diff.changes.length === 0) console.log('No per-question changes.');
  for (const c of diff.changes) console.log(`${c.questionId.padEnd(12)} ${c.field.padEnd(22)} ${String(c.before)} → ${String(c.after)}`);
  for (const [k, v] of Object.entries(diff.totals)) {
    console.log(`${k.padEnd(16)} ${pct(v.before)} → ${pct(v.after)} (${v.delta >= 0 ? '+' : ''}${(v.delta * 100).toFixed(1)} pts)`);
  }
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'run') await evalRun(rest);
else if (command === 'compare') evalCompare(rest);
else fail('Usage: eval run [--questions <path>] [--only <id,...>] | eval compare <a> <b>');
