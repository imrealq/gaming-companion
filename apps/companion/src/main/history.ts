// Spec 007, data-model.md: the last answered questions per game in <userData>/history.json.
import fs from 'node:fs';
import path from 'node:path';
import { ActionCard } from '../answer/card-schema.js';
import type { Logger } from '../log.js';
import type { HistoryItem } from '../shared/ipc-types.js';

const MAX_ENTRIES = 10;
const VERSION = 1;

export interface HistoryEntry {
  question: string;
  card: ActionCard;
  followUps: string[];
  answeredAt: string;
}

export type History = ReturnType<typeof createHistory>;

/** Research R4: case, spacing and Unicode form do not make a new entry. */
const keyOf = (question: string) => question.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase();

function isEntry(value: unknown): value is HistoryEntry {
  const e = value as Partial<HistoryEntry> | null;
  return typeof e?.question === 'string' && typeof e.answeredAt === 'string' && Array.isArray(e.followUps)
    && e.followUps.every(f => typeof f === 'string') && ActionCard.safeParse(e.card).success;
}

/** Research R5: anything unreadable gives empty history, so the overlay works as before (SC-004). */
function load(file: string, logger: Logger): Record<string, HistoryEntry[]> {
  if (!fs.existsSync(file)) return {};
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8')) as { version?: unknown; games?: unknown };
    if (data.version !== VERSION || typeof data.games !== 'object' || data.games === null) throw new Error(`unknown version ${String(data.version)}`);
    return Object.fromEntries(Object.entries(data.games as Record<string, unknown>)
      .map(([game, entries]) => [game, Array.isArray(entries) ? entries.filter(isEntry).slice(0, MAX_ENTRIES) : []]));
  }
  catch (err) {
    logger.info('history not read, starting empty', err);
    return {};
  }
}

export function createHistory({ dir, logger }: { dir: string; logger: Logger }) {
  const file = path.join(dir, 'history.json');
  const games = load(file, logger);

  const write = () => {
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify({ version: VERSION, games })}\n`, { mode: 0o600 });
    fs.renameSync(tmp, file);
  };

  return {
    record(game: string, entry: HistoryEntry): void {
      const key = keyOf(entry.question);
      games[game] = [{ ...entry, question: entry.question.trim() }, ...(games[game] ?? []).filter(e => keyOf(e.question) !== key)].slice(0, MAX_ENTRIES);
      try {
        write();
      }
      catch (err) {
        logger.error('history not saved', err);
      }
    },

    /** Spec 007 FR-011: Clear history empties the current game's list. */
    clear(game: string): void {
      delete games[game];
      try {
        write();
      }
      catch (err) {
        logger.error('history not cleared', err);
      }
    },

    list: (game: string): HistoryItem[] => (games[game] ?? []).map(({ question, answeredAt }) => ({ question, answeredAt })),

    get: (game: string, question: string): HistoryEntry | undefined => (games[game] ?? []).find(e => keyOf(e.question) === keyOf(question)),
  };
}
