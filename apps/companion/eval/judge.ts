// Research R10: openevals RAG groundedness prompt, judged by a model other than the answer model.
// gpt-oss on Ollama Cloud ignores the JSON schema in `format` and does not reliably call a scoring
// tool, so openevals' structured output fails on it. The judge asks for a JSON reply in plain text and
// parses it leniently (fences, Markdown around it), with one retry.
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { AIMessage, HumanMessage, type BaseMessage } from '@langchain/core/messages';
import { RAG_GROUNDEDNESS_PROMPT } from 'openevals';

/** `context` is the passages the answer used; `outputs` is the card JSON. */
export type Judge = (input: { context: string; outputs: string }) => Promise<{ grounded: boolean; reason: string }>;

const REPLY_FORMAT = '\nReply with only one JSON object and nothing else: '
  + '{"reasoning": "<short explanation>", "score": true or false}. '
  + '"score" is true when the output is grounded in the context.';
const RETRY = 'Your reply was not the JSON object asked for. Reply again with only '
  + '{"reasoning": "<short explanation>", "score": true or false}.';

function textOf(message: BaseMessage): string {
  const { content } = message;
  if (typeof content === 'string') return content;
  return content.map(part => ('text' in part && typeof part.text === 'string' ? part.text : '')).join('');
}

/** The verdict in a judge reply, or null when it has none. */
export function parseVerdict(reply: string): { grounded: boolean; reason: string } | null {
  const start = reply.indexOf('{');
  const end = reply.lastIndexOf('}');
  if (start !== -1 && end > start) {
    try {
      const value = JSON.parse(reply.slice(start, end + 1)) as { score?: unknown; reasoning?: unknown };
      if (typeof value.score === 'boolean') {
        return { grounded: value.score, reason: typeof value.reasoning === 'string' ? value.reasoning : '' };
      }
    }
    catch {
      // Fall through to the field match below.
    }
  }
  const score = /"score"\s*:\s*(true|false)/i.exec(reply);
  if (!score) return null;
  const reasoning = /"reasoning"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(reply);
  return { grounded: score[1]!.toLowerCase() === 'true', reason: reasoning?.[1] ?? '' };
}

export function createGroundednessJudge(model: BaseChatModel): Judge {
  return async ({ context, outputs }) => {
    const prompt = RAG_GROUNDEDNESS_PROMPT.replace('{context}', () => context).replace('{outputs}', () => outputs) + REPLY_FORMAT;
    const messages: BaseMessage[] = [new HumanMessage(prompt)];
    const first = await model.invoke(messages);
    const verdict = parseVerdict(textOf(first));
    if (verdict) return verdict;
    const second = await model.invoke([...messages, new AIMessage(textOf(first)), new HumanMessage(RETRY)]);
    return parseVerdict(textOf(second))
      // Counted as not grounded, with the reason saying why, so a bad judge reply never stops the run.
      ?? { grounded: false, reason: `judge reply could not be parsed: ${textOf(second).slice(0, 200)}` };
  };
}
