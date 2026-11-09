import { parseArgs } from 'node:util';
import { OllamaEmbedder } from '../embed/ollama.js';
import { resolveDataDir } from '../paths.js';
import { PICTURE_FIELDS } from '../games.js';
import { MediaWikiSource } from '../source/mediawiki.js';
import { LockHeldError } from '../sync/lock.js';
import { runSync, type SyncSummary } from '../sync/sync.js';

// pnpm sync [--rebuild] [--limit <n>]  (contracts/cli.md)

function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return `${Math.floor(seconds / 60)}m${String(seconds % 60).padStart(2, '0')}s`;
}

function formatSummary(summary: SyncSummary, ms: number): string {
  const lines = [
    `Sync #${summary.syncId} ${summary.status} in ${formatDuration(ms)}`,
    `  added ${summary.added}  updated ${summary.updated}  removed ${summary.removed}  `
    + `skipped ${summary.skipped}  failed ${summary.failed}  vectors missing ${summary.vectorsMissing}`,
  ];
  if (PICTURE_FIELDS.dst !== null) {
    lines.push(`  pictures: ${summary.picturesStored} stored, ${summary.picturesFailed} failed`);
  }
  if (summary.failures.length > 0) {
    lines.push(`  failed: ${summary.failures.map(f => `"${f.title}" (${f.error})`).join(', ')}`);
  }
  return lines.join('\n');
}

async function main(): Promise<number> {
  const { values } = parseArgs({ options: { rebuild: { type: 'boolean' }, limit: { type: 'string' } } });
  const limit = values.limit === undefined ? undefined : Number(values.limit);
  if (limit !== undefined && !(Number.isInteger(limit) && limit > 0)) {
    console.error('--limit must be a positive integer');
    return 1;
  }

  const started = Date.now();
  const wiki = new MediaWikiSource();
  try {
    const summary = await runSync({
      dataDir: resolveDataDir(),
      source: wiki,
      pictureSource: wiki,
      embedder: new OllamaEmbedder(),
      rebuild: values.rebuild ?? false,
      ...(limit === undefined ? {} : { limit }),
      onProgress: message => console.error(message),
    });
    console.log(formatSummary(summary, Date.now() - started));
    return summary.status === 'completed' ? 0 : 2;
  }
  catch (error) {
    if (error instanceof LockHeldError) {
      console.error(error.message);
      return 3;
    }
    console.error(error);
    console.error('Sync stopped. wiki.db is unchanged; rerun `pnpm sync` to resume from staging.');
    return 1;
  }
}

process.exitCode = await main();
