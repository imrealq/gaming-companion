// Research R10: openevals RAG groundedness prompt, judged by a model other than the answer model.
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { createLLMAsJudge, RAG_GROUNDEDNESS_PROMPT } from 'openevals';

/** `context` is the passages the answer used; `outputs` is the card JSON. */
export type Judge = (input: { context: string; outputs: string }) => Promise<{ grounded: boolean; reason: string }>;

export function createGroundednessJudge(model: BaseChatModel): Judge {
  // Ollama's default structured output sends a JSON schema in `format`, which gpt-oss on Ollama Cloud
  // ignores (it answers in Markdown and the JSON parse fails). Tool calling is honored, so use it.
  const evaluator = createLLMAsJudge({
    prompt: RAG_GROUNDEDNESS_PROMPT, judge: model, feedbackKey: 'groundedness', useReasoning: true,
    structuredOutputOptions: { method: 'functionCalling' },
  });
  return async ({ context, outputs }) => {
    const result = await evaluator({ context, outputs });
    return { grounded: result.score === true || result.score === 1, reason: result.comment ?? '' };
  };
}
