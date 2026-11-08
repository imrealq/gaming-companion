import type { ActionCard } from './card-schema.js';

export interface Passage {
  title: string;
  section: string; // "" for a get_page result or a lead section
  excerpt: string;
  url: string;
}

export type AnswerErrorKind = 'timeout' | 'network' | 'auth' | 'no_credit' | 'no_wiki_data' | 'cancelled';

export type AnswerOutcome = 'card' | 'card_after_retry' | 'fallback' | 'error';

export interface AnswerAttempt {
  requestId: string;
  question: string;
  passagesUsed: Passage[];
  toolRounds: number; // at most 4
  card: ActionCard;
  outcome: AnswerOutcome;
  error?: { kind: AnswerErrorKind; message: string };
  durationMs: number;
  degraded: boolean;
}
