import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { parseArgs } from 'node:util';
import { evaluateQuestion, summarize, type EvalQuestion, type EvalRun } from '../../eval/metrics.js';
import { createWikiCore, resolveRetrieverName } from '../core.js';
import { OllamaEmbedder } from '../embed/ollama.js';
import { dbPath, resolveDataDir } from '../paths.js';
import { getMeta, openReadable } from '../store/db.js';

// pnpm eval:retrieval --label <name> [--k <n>] [--retriever fixture|maintainer]  (contracts/cli.md)

const QUESTIONS = new URL('../../eval/retrieval-questions.json', import.meta.url);
const RUNS_DIR = new URL('../../eval/runs/', import.meta.url);

function coreCommit(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  }
  catch {
    return 'unknown';
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { label: { type: 'string' }, k: { type: 'string', default: '5' }, retriever: { type: 'string' } },
  });
  if (!values.label || !/^[\w.-]+$/.test(values.label)) {
    throw new Error('--label <name> is required (letters, digits, ".", "_" or "-").');
  }
  const k = Number(values.k);
  const retriever = resolveRetrieverName(values.retriever);
  const questionsText = fs.readFileSync(QUESTIONS, 'utf8');
  const questions = JSON.parse(questionsText) as EvalQuestion[];

  const embedder = new OllamaEmbedder();
  const db = openReadable(dbPath(resolveDataDir(), 'dst'), { embeddingModel: embedder.model, embeddingDim: embedder.dimension });
  const knownTitles = new Set(db.prepare('SELECT title FROM pages').pluck().all() as string[]);
  const dbSyncId = Number(getMeta(db, 'last_completed_sync_id'));
  db.close();

  const core = createWikiCore({ retriever, embedder });
  const missing = new Map<string, string[]>();
  const results = [];
  for (const question of questions) {
    const absent = question.expectedPages.filter(title => !knownTitles.has(title));
    if (absent.length > 0) missing.set(question.id, absent);
    const { results: hits } = await core.retriever.search(question.query, { k });
    results.push(evaluateQuestion(question, hits.map(h => h.metadata.title), k, { invalid: absent.length > 0 }));
  }
  const retrieverVersion = core.retriever.version;
  core.close();

  const createdAt = new Date().toISOString();
  const run: EvalRun = {
    label: values.label,
    createdAt,
    retriever,
    retrieverVersion,
    coreCommit: coreCommit(),
    k,
    embeddingModel: embedder.model,
    dbSyncId,
    questionSetHash: createHash('sha256').update(questionsText).digest('hex').slice(0, 16),
    metrics: summarize(results),
    questions: results,
  };
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const file = new URL(`${createdAt.replace(/[:.]/g, '-')}-${values.label}.json`, RUNS_DIR);
  fs.writeFileSync(file, `${JSON.stringify(run, null, 2)}\n`);

  const { metrics } = run;
  console.log(`retriever=${retriever} k=${k} questions=${questions.length} valid=${metrics.validCount} invalid=${metrics.invalidCount}`);
  console.log(`recall@${k} ${metrics.recallAtK.toFixed(2)}   MRR ${metrics.mrr.toFixed(2)}`);
  if (missing.size > 0) {
    const list = [...missing].map(([id, titles]) => `${id} (expected page ${titles.map(t => `"${t}"`).join(', ')} not in DB)`);
    console.log(`invalid: ${list.join(', ')}`);
  }
  const worst = results.filter(r => r.status === 'ok').sort((a, b) => a.reciprocalRank - b.reciprocalRank).slice(0, 5);
  console.log(`worst:   ${worst.map(r => `${r.id} rr=${r.reciprocalRank.toFixed(2)}`).join('  ')}`);
  console.log(`saved:   ${file.pathname}`);
}

await main();
