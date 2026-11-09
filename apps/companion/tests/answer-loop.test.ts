import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { runAnswerLoop } from '../src/answer/answer-loop.js';
import { createScriptedProvider, type ScriptedTurn } from '../src/model/scripted.js';
import { createTestCore, type TestCore } from './helpers/fake-core.js';
import { craftCard, emit, genericCard, mobCard, notFoundCard, page, search } from './helpers/turns.js';

const prompt = { text: '# version: test\nSYSTEM PROMPT', version: 'test' };
let t: TestCore;
beforeEach(() => {
  t = createTestCore();
});
afterEach(() => t.cleanup());

function run(script: ScriptedTurn[], question = 'Làm Rope cần gì?', signal = new AbortController().signal) {
  const provider = createScriptedProvider(script);
  const result = runAnswerLoop({ model: provider.chatModel('m'), core: t.core, prompt, question, signal });
  return { provider, result };
}

describe('runAnswerLoop', () => {
  it('US2-1: search → page → craft card', async () => {
    const { provider, result } = run([search('rope'), page('Rope'), emit(craftCard)]);
    const attempt = await result;
    expect(attempt.outcome).toBe('card');
    expect(attempt.card).toEqual(craftCard);
    expect(attempt.toolRounds).toBe(2);
    expect(attempt.passagesUsed.length).toBeGreaterThan(1);
    expect(attempt.passagesUsed).toContainEqual(expect.objectContaining({ title: 'Rope', section: '' }));
    expect(provider.calls[0]!.messages[0]!.content).toBe(prompt.text);
    expect(provider.calls[0]!.tools).toEqual(['search_wiki', 'get_page', 'emit_card']);
  });

  it('US2-2: a mob card keeps health null', async () => {
    const attempt = await run([search('deerclops'), emit(mobCard)]).result;
    expect(attempt.card).toMatchObject({ type: 'mob', health: null });
  });

  it('US2-3: a generic card', async () => {
    expect((await run([emit(genericCard)]).result).card).toEqual(genericCard);
  });

  it('tells the model the card language detected from the question', async () => {
    const vi = run([emit(genericCard)]);
    await vi.result;
    expect(vi.provider.calls[0]!.messages[1]!.content).toBe('Làm Rope cần gì?\n\n(Write all card text in Vietnamese.)');
    const en = run([emit(genericCard)], 'How do I make rope?');
    await en.result;
    expect(en.provider.calls[0]!.messages[1]!.content).toContain('(Write all card text in English.)');
  });

  it('US2-5: retries once with the zod error as a tool message', async () => {
    const { provider, result } = run([emit({ ...craftCard, steps: [] }), emit(craftCard)]);
    const attempt = await result;
    expect(attempt.outcome).toBe('card_after_retry');
    const second = provider.calls[1]!.messages;
    const toolMessage = second.at(-1) as ToolMessage;
    expect(toolMessage).toBeInstanceOf(ToolMessage);
    expect(toolMessage.content).toContain('steps');
  });

  it('US2-5: two invalid cards give the fallback', async () => {
    const attempt = await run([emit({ type: 'weapon' }), emit({ type: 'weapon' })]).result;
    expect(attempt.outcome).toBe('fallback');
    expect(attempt.card).toMatchObject({ type: 'generic', notFound: false });
  });

  it('a plain-text reply gives the fallback in the question language', async () => {
    const vi = await run([new AIMessage('just text')]).result;
    expect(vi.outcome).toBe('fallback');
    expect(vi.card).toMatchObject({ title: 'Không tạo được câu trả lời hợp lệ' });
    const en = await run([new AIMessage('just text')], 'How do I make rope?').result;
    expect(en.card).toMatchObject({ title: 'Could not produce a valid answer' });
  });

  it('reads a valid card written as JSON text, with or without a fence', async () => {
    const bare = await run([new AIMessage(JSON.stringify(genericCard))]).result;
    expect(bare).toMatchObject({ outcome: 'card', card: genericCard });
    const fenced = await run([new AIMessage(`\`\`\`json\n${JSON.stringify({ card: mobCard })}\n\`\`\``)]).result;
    expect(fenced).toMatchObject({ outcome: 'card', card: mobCard });
    expect((await run([new AIMessage('{"type":"weapon"}')]).result).outcome).toBe('fallback');
  });

  it('US2-6: a notFound card passes through', async () => {
    expect((await run([search('warp drive'), emit(notFoundCard)]).result).card).toEqual(notFoundCard);
  });

  it('after 4 tool rounds the last call binds only emit_card', async () => {
    const { provider, result } = run([search('a'), search('b'), search('c'), search('d'), emit(genericCard)]);
    const attempt = await result;
    expect(attempt.toolRounds).toBe(4);
    expect(attempt.outcome).toBe('card');
    expect(provider.calls[4]!.tools).toEqual(['emit_card']);
    const last = provider.calls[4]!.messages.at(-1)!;
    expect(last).toBeInstanceOf(HumanMessage);
    expect(last.content).toContain('notFound');
    expect(provider.calls[3]!.messages.at(-1)).toBeInstanceOf(ToolMessage);
  });

  it('a non-emit call after the budget gives the fallback', async () => {
    const attempt = await run([search('a'), search('b'), search('c'), search('d'), search('e')]).result;
    expect(attempt.outcome).toBe('fallback');
    expect(attempt.toolRounds).toBe(4);
  });

  it('an aborted signal stops the loop', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(run([emit(genericCard)], 'q', controller.signal).result).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('records degraded search', async () => {
    t.degrade();
    expect((await run([search('rope'), emit(genericCard)]).result).degraded).toBe(true);
  });
});
