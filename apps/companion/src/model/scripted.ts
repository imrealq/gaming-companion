// Scripted fake model for tests, the dev switch and the eval harness tests (Constitution VII).
import {
  BaseChatModel,
  type BaseChatModelCallOptions,
  type BindToolsInput,
} from '@langchain/core/language_models/chat_models';
import { AIMessage, type BaseMessage } from '@langchain/core/messages';
import type { ChatResult } from '@langchain/core/outputs';
import type { KeyCheckResult, ModelProvider } from './provider.js';

/** A reply, a thrown error, or a function for replies that wait (for example until aborted). */
export type ScriptedTurn = AIMessage | Error | ((signal?: AbortSignal) => Promise<AIMessage>);

export interface ScriptedCall {
  model: string;
  messages: BaseMessage[];
  tools: string[];
}

interface CallOptions extends BaseChatModelCallOptions {
  tools?: BindToolsInput[];
}

function toolName(t: BindToolsInput): string {
  const named = t as { name?: string; function?: { name?: string } };
  return named.name ?? named.function?.name ?? '?';
}

class ScriptedChatModel extends BaseChatModel<CallOptions> {
  constructor(
    private readonly modelName: string,
    private readonly next: () => ScriptedTurn | undefined,
    private readonly record: (call: ScriptedCall) => void,
  ) {
    super({});
  }

  _llmType(): string {
    return 'scripted';
  }

  override bindTools(tools: BindToolsInput[]) {
    return this.withConfig({ tools });
  }

  async _generate(messages: BaseMessage[], options: this['ParsedCallOptions']): Promise<ChatResult> {
    this.record({ model: this.modelName, messages: [...messages], tools: (options.tools ?? []).map(toolName) });
    if (options.signal?.aborted) throw Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
    const turn = this.next();
    if (turn === undefined) throw new Error('script exhausted');
    if (turn instanceof Error) throw turn;
    const message = turn instanceof AIMessage ? turn : await turn(options.signal);
    return { generations: [{ message, text: typeof message.content === 'string' ? message.content : '' }] };
  }
}

export interface ScriptedProvider extends ModelProvider {
  readonly calls: ScriptedCall[];
}

export function createScriptedProvider(
  script: ScriptedTurn[],
  options: { keyCheck?: KeyCheckResult } = {},
): ScriptedProvider {
  const queue = [...script];
  const calls: ScriptedCall[] = [];
  return {
    calls,
    chatModel: model => new ScriptedChatModel(model, () => queue.shift(), call => calls.push(call)),
    checkKey: () => Promise.resolve(options.keyCheck ?? 'valid'),
  };
}

interface JsonTurn {
  content?: string;
  tool_calls?: { name: string; args: Record<string, unknown> }[];
}

/** Turns for the GC_SCRIPTED_MODEL dev switch: `[{ content?, tool_calls?: [{ name, args }] }]`. */
export function turnsFromJson(json: unknown): AIMessage[] {
  if (!Array.isArray(json)) throw new Error('A scripted model file must hold a JSON array of turns.');
  return (json as JsonTurn[]).map((turn, i) => new AIMessage({
    content: turn.content ?? '',
    tool_calls: (turn.tool_calls ?? []).map((c, j) => ({ id: `scripted-${i}-${j}`, name: c.name, args: c.args, type: 'tool_call' as const })),
  }));
}
