import type { AnswerErrorKind } from '../answer/types.js';

const MESSAGES: Record<AnswerErrorKind, string> = {
  auth: 'Ollama Cloud rejected the API key. Replace the key or try again.',
  no_credit: 'The Ollama Cloud account has no credit or has reached its quota.',
  timeout: 'The answer took longer than 40 seconds.',
  cancelled: 'The request was replaced by a newer question.',
  network: 'Could not reach Ollama Cloud. Check the connection and try again.',
  no_wiki_data: 'No wiki data found. Run `pnpm sync` first.',
};

const CREDIT = /credit|quota|billing/i;
const NETWORK = /fetch failed|ECONNREFUSED|ENOTFOUND|ECONNRESET|ETIMEDOUT|EAI_AGAIN/i;

function statusOf(err: object): number | undefined {
  const e = err as { status?: unknown; status_code?: unknown; response?: { status?: unknown } };
  const status = e.status ?? e.status_code ?? e.response?.status;
  if (typeof status === 'number') return status;
  // ChatOllama puts the HTTP status only in the message, e.g. "... (status code: 401)".
  const match = /status(?: code)?:? (\d{3})/i.exec(String((err as Error).message));
  return match ? Number(match[1]) : undefined;
}

/** Maps a provider failure to a short, user-facing message with no key and no response body. */
export function classifyProviderError(err: unknown, ctx: { timedOut: boolean }): { kind: AnswerErrorKind; message: string } {
  const kind = classify(err, ctx);
  return { kind, message: MESSAGES[kind] };
}

function classify(err: unknown, ctx: { timedOut: boolean }): AnswerErrorKind {
  if (typeof err !== 'object' || err === null) return 'network';
  const text = String((err as Error).message ?? '');
  if ((err as Error).name === 'AbortError' || ctx.timedOut) return ctx.timedOut ? 'timeout' : 'cancelled';
  const status = statusOf(err);
  if (status === 401) return 'auth';
  if (status === 402) return 'no_credit';
  if ((status === 403 || status === 429) && CREDIT.test(text)) return 'no_credit';
  if (NETWORK.test(text)) return 'network';
  return 'network';
}
