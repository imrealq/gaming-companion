// Research R8: one AbortController per request, newer requests replace older ones, 40 s timeout.
import { WikiCoreError, type WikiCore } from '@gaming-companion/core';
import type { Logger } from '../log.js';
import { classifyProviderError } from '../model/errors.js';
import type { ModelProvider } from '../model/provider.js';
import type { AskResult, CardPicture } from '../shared/ipc-types.js';
import type { ActionCard } from './card-schema.js';
import { cardNames } from './card-names.js';
import { runAnswerLoop } from './answer-loop.js';
import { suggestFollowUps } from './follow-ups.js';
import { detectLang } from './lang.js';

export interface AskServiceOptions {
  provider: ModelProvider;
  answerModel: string;
  core: Pick<WikiCore, 'retriever' | 'pages' | 'pictures'>;
  prompt: { text: string };
  logger: Logger;
  timeoutMs?: number;
}

export interface AskService {
  ask(requestId: string, question: string): Promise<AskResult>;
  cancel(requestId: string): void;
}

/** Spec 006: pictures for the names on the card. A failed lookup leaves the card without pictures. */
export async function cardPictures(core: Pick<WikiCore, 'pictures'>, card: ActionCard, logger: Logger): Promise<Record<string, CardPicture>> {
  try {
    const found = await core.pictures.getPictures(cardNames(card));
    return Object.fromEntries([...found].map(([name, p]) => [name, {
      src: `data:${p.mime};base64,${Buffer.from(p.data).toString('base64')}`,
      width: p.width,
      height: p.height,
      pageTitle: p.pageTitle,
    }]));
  }
  catch (err) {
    logger.error('pictures failed', err);
    return {};
  }
}

export function createAskService({ provider, answerModel, core, prompt, logger, timeoutMs = 40_000 }: AskServiceOptions): AskService {
  let current: { requestId: string; controller: AbortController } | undefined;
  let degradedLogged = false;

  return {
    async ask(requestId, question) {
      current?.controller.abort();
      const controller = new AbortController();
      current = { requestId, controller };
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      const isStale = () => current?.requestId !== requestId;

      try {
        const attempt = await runAnswerLoop({ model: provider.chatModel(answerModel), core, prompt, question, signal: controller.signal });
        if (isStale()) return { status: 'stale', requestId };
        if (attempt.degraded && !degradedLogged) {
          degradedLogged = true;
          logger.info('wiki search is degraded (keyword-only) in this session');
        }
        const usedFallback = attempt.outcome === 'fallback';
        const pictures = usedFallback ? {} : await cardPictures(core, attempt.card, logger);
        if (isStale()) return { status: 'stale', requestId };
        return { status: 'ok', requestId, card: attempt.card, followUps: suggestFollowUps(attempt.card, detectLang(question)), usedFallback, pictures };
      }
      catch (err) {
        if (isStale()) return { status: 'stale', requestId };
        if (err instanceof WikiCoreError && err.code !== 'invalid_query') {
          logger.error(`ask failed: ${err.code}`);
          return { status: 'error', requestId, kind: 'no_wiki_data', message: err.message, retryable: false };
        }
        const { kind, message } = classifyProviderError(err, { timedOut });
        if (kind === 'cancelled') return { status: 'stale', requestId };
        logger.error(`ask failed: ${kind}`, err);
        return { status: 'error', requestId, kind, message, retryable: kind !== 'no_wiki_data' };
      }
      finally {
        clearTimeout(timer);
        if (!isStale()) current = undefined;
      }
    },

    cancel(requestId) {
      if (current?.requestId !== requestId) return;
      current.controller.abort();
      current = undefined;
    },
  };
}
