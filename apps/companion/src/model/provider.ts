// contracts/model-and-retrieval.md
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';

export type KeyCheckResult = 'valid' | 'invalid' | 'no_credit' | 'unreachable';

export interface ModelProvider {
  /** Builds a tool-capable chat model for the given model name. */
  chatModel(model: string): BaseChatModel;
  /** One-token request used to classify the key (research R9). */
  checkKey(model: string, signal: AbortSignal): Promise<KeyCheckResult>;
}
