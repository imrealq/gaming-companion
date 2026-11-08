import fs from 'node:fs';
import { diffRuns, type EvalRun, type RankChange } from '../../eval/metrics.js';

// pnpm eval:compare <runA.json> <runB.json>  (contracts/cli.md)

const [fileA, fileB] = process.argv.slice(2);
if (!fileA || !fileB) {
  console.error('Usage: pnpm eval:compare <runA.json> <runB.json>');
  process.exit(1);
}
const read = (file: string) => JSON.parse(fs.readFileSync(file, 'utf8')) as EvalRun;
const a = read(fileA);
const b = read(fileB);
const diff = diffRuns(a, b);

const signed = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(2)}`;
const rank = (r: number | null) => (r === null ? '-' : String(r));
const changes = (list: RankChange[]) => list.map(c => `${c.id} ${rank(c.before)}→${rank(c.after)}`).join('  ') || '(none)';

for (const warning of diff.warnings) console.log(`warning: ${warning}`);
console.log(`${a.label} (${a.retrieverVersion}) → ${b.label} (${b.retrieverVersion})`);
console.log(`recall@${b.k} ${diff.recallAtK.before.toFixed(2)} → ${diff.recallAtK.after.toFixed(2)} (${signed(diff.recallAtK.delta)})`
  + `   MRR ${diff.mrr.before.toFixed(2)} → ${diff.mrr.after.toFixed(2)} (${signed(diff.mrr.delta)})`);
console.log(`improved:      ${changes(diff.improved)}`);
console.log(`regressed:     ${changes(diff.regressed)}`);
console.log(`newly invalid: ${diff.newlyInvalid.join('  ') || '(none)'}`);
