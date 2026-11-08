import { AIMessage, HumanMessage } from '@langchain/core/messages';
import { tool } from '@langchain/core/tools';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createScriptedProvider } from '../src/model/scripted.js';

const echo = tool(() => 'x', { name: 'echo', description: 'echo', schema: z.object({ a: z.string() }) });

describe('createScriptedProvider', () => {
  it('returns scripted messages in order, with tool_calls', async () => {
    const provider = createScriptedProvider([
      new AIMessage({ content: '', tool_calls: [{ id: '1', name: 'echo', args: { a: 'b' } }] }),
      new AIMessage('done'),
    ]);
    const model = provider.chatModel('m');
    const first = await model.invoke([new HumanMessage('hi')]);
    expect(first.tool_calls).toEqual([expect.objectContaining({ name: 'echo', args: { a: 'b' } })]);
    expect((await model.invoke([new HumanMessage('again')])).content).toBe('done');
  });

  it('throws scripted errors', async () => {
    const provider = createScriptedProvider([new Error('boom')]);
    await expect(provider.chatModel('m').invoke('hi')).rejects.toThrow('boom');
  });

  it('records received messages and bound tool names', async () => {
    const provider = createScriptedProvider([new AIMessage('a')]);
    const bound = provider.chatModel('m').bindTools!([echo]);
    await bound.invoke([new HumanMessage('q')]);
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0]!.tools).toEqual(['echo']);
    expect(provider.calls[0]!.messages.map(m => m.content)).toEqual(['q']);
  });

  it('throws "script exhausted" when the script runs out', async () => {
    const provider = createScriptedProvider([]);
    await expect(provider.chatModel('m').invoke('hi')).rejects.toThrow('script exhausted');
  });

  it('returns the scripted key check', async () => {
    const provider = createScriptedProvider([], { keyCheck: 'invalid' });
    expect(await provider.checkKey('m', new AbortController().signal)).toBe('invalid');
  });
});
