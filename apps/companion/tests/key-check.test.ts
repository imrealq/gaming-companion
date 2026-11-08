import { describe, expect, it } from 'vitest';
import { createOllamaCloudProvider } from '../src/model/ollama-cloud.js';

function respond(status: number, body = '') {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetch = (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: url instanceof Request ? url.url : url.toString(), init: init ?? {} });
    return Promise.resolve(new Response(body, { status }));
  };
  return { fetch, calls };
}

const check = (f: typeof globalThis.fetch) => createOllamaCloudProvider('sk-k', f).checkKey('gpt-oss:120b', new AbortController().signal);

describe('checkKey', () => {
  it('sends a one-token chat to Ollama Cloud with the key', async () => {
    const r = respond(200, '{}');
    expect(await check(r.fetch)).toBe('valid');
    expect(r.calls[0]!.url).toBe('https://ollama.com/api/chat');
    expect(new Headers(r.calls[0]!.init.headers).get('Authorization')).toBe('Bearer sk-k');
    const body = JSON.parse(r.calls[0]!.init.body as string) as { model: string; stream: boolean; options: { num_predict: number } };
    expect(body).toMatchObject({ model: 'gpt-oss:120b', stream: false, options: { num_predict: 1 } });
  });

  it('classifies the response', async () => {
    expect(await check(respond(401).fetch)).toBe('invalid');
    expect(await check(respond(402).fetch)).toBe('no_credit');
    expect(await check(respond(403, 'out of credits').fetch)).toBe('no_credit');
    expect(await check(respond(429, 'quota exceeded').fetch)).toBe('no_credit');
    expect(await check(respond(503).fetch)).toBe('unreachable');
  });

  it('maps a thrown TypeError to unreachable', async () => {
    const failing = (() => Promise.reject(new TypeError('fetch failed'))) as typeof globalThis.fetch;
    expect(await check(failing)).toBe('unreachable');
  });
});
