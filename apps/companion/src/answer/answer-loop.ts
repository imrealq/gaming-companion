// Research R4: tool loop with a 4-round budget, one retry for an invalid card, then a fallback.
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { HumanMessage, SystemMessage, ToolMessage, type BaseMessage } from '@langchain/core/messages';
import type { StructuredToolInterface } from '@langchain/core/tools';
import type { WikiCore } from '@gaming-companion/core';
import { fallbackCard, parseCard, type ActionCard } from './card-schema.js';
import { detectLang } from './lang.js';
import { createWikiTools } from './tools.js';
import type { AnswerAttempt } from './types.js';

export const MAX_TOOL_ROUNDS = 4;

export interface AnswerLoopInput {
  model: BaseChatModel;
  core: Pick<WikiCore, 'retriever' | 'pages'>;
  prompt: { text: string };
  question: string;
  signal: AbortSignal;
}

export type LoopResult = Omit<AnswerAttempt, 'requestId' | 'durationMs'>;

/** Throws provider and core errors (and AbortError); the caller classifies them. */
export async function runAnswerLoop({ model, core, prompt, question, signal }: AnswerLoopInput): Promise<LoopResult> {
  const collector = { passages: [], degraded: false };
  const { searchWiki, getPage, emitCard } = createWikiTools(core, collector);
  const allTools = [searchWiki, getPage, emitCard];
  const lookup = new Map<string, StructuredToolInterface>([[searchWiki.name, searchWiki], [getPage.name, getPage]]);

  // The prompt rule alone is not enough: gemma4 wrote Vietnamese cards for English questions (research R3).
  const language = detectLang(question) === 'vi' ? 'Vietnamese' : 'English';
  const messages: BaseMessage[] = [
    new SystemMessage(prompt.text),
    new HumanMessage(`${question}\n\n(Write all card text in ${language}.)`),
  ];
  let toolRounds = 0;
  let retried = false;

  const done = (result: Pick<LoopResult, 'card' | 'outcome'>): LoopResult => ({
    question, passagesUsed: collector.passages, toolRounds, degraded: collector.degraded, ...result,
  });
  const fallback = () => done({ card: fallbackCard(detectLang(question)), outcome: 'fallback' });

  for (;;) {
    signal.throwIfAborted();
    const budgetSpent = toolRounds >= MAX_TOOL_ROUNDS;
    const bound = model.bindTools!(budgetSpent ? [emitCard] : allTools);
    const reply = await bound.invoke(messages, { signal });
    messages.push(reply);

    const calls = reply.tool_calls ?? [];
    if (calls.length === 0) {
      // Some models (gpt-oss) write the card as JSON text instead of calling emit_card.
      const fromText = cardFromText(reply.content);
      return fromText ? done({ card: fromText, outcome: retried ? 'card_after_retry' : 'card' }) : fallback();
    }

    const emit = calls.find(c => c.name === emitCard.name);
    if (emit) {
      const parsed = parseCard((emit.args as { card?: unknown }).card);
      if (parsed.ok) return done({ card: parsed.card, outcome: retried ? 'card_after_retry' : 'card' });
      if (retried) return fallback();
      retried = true;
      messages.push(new ToolMessage({
        tool_call_id: emit.id ?? '',
        content: `Invalid card:\n${parsed.error}\nCall emit_card again with a corrected card.`,
      }));
      continue;
    }

    if (budgetSpent) return fallback();
    for (const c of calls) {
      const t = lookup.get(c.name);
      const content = t ? await t.invoke(c.args, { signal }) as string : `Unknown tool "${c.name}".`;
      messages.push(new ToolMessage({ tool_call_id: c.id ?? '', content }));
    }
    toolRounds++;
    // Models keep calling search_wiki even when only emit_card is bound, so say it in words too.
    if (toolRounds === MAX_TOOL_ROUNDS) messages.push(new HumanMessage(BUDGET_SPENT));
  }
}

const BUDGET_SPENT = 'The lookup budget is used up. Call emit_card now with the best card from what you found. '
  + 'If the wiki did not contain the answer, emit a generic card with notFound set to true.';

/** A card written as JSON text, optionally in a ```json fence and optionally wrapped as {"card": ...}. */
function cardFromText(content: unknown): ActionCard | null {
  if (typeof content !== 'string') return null;
  const text = content.trim().replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, '');
  if (!text.startsWith('{')) return null;
  try {
    const value = JSON.parse(text) as { card?: unknown };
    const parsed = parseCard(value.card ?? value);
    return parsed.ok ? parsed.card : null;
  }
  catch {
    return null;
  }
}
