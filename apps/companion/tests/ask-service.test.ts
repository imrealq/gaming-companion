import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAskService } from '../src/answer/ask-service.js';
import type { Logger } from '../src/log.js';
import { createScriptedProvider, type ScriptedTurn } from '../src/model/scripted.js';
import { createTestCore, type TestCore } from './helpers/fake-core.js';
import { craftCard, emit, genericCard, search } from './helpers/turns.js';

const prompt = { text: '# version: test\nP', version: 'test' };
let t: TestCore;
let lines: string[];
const logger: Logger = { error: (m, d) => lines.push(`E ${m} ${String(d)}`), info: (m, d) => lines.push(`I ${m} ${String(d)}`) };

beforeEach(() => {
  t = createTestCore();
  lines = [];
});
afterEach(() => {
  vi.useRealTimers();
  t.cleanup();
});

/** Waits until aborted, then rejects like fetch does. */
const hang: ScriptedTurn = signal => new Promise((_, reject) => {
  signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
});
const http = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

function service(script: ScriptedTurn[]) {
  return createAskService({ provider: createScriptedProvider(script), answerModel: 'm', core: t.core, prompt, logger });
}

describe('createAskService', () => {
  it('times out at 40 s', async () => {
    vi.useFakeTimers();
    const pending = service([hang]).ask('r1', 'q');
    await vi.advanceTimersByTimeAsync(40_000);
    expect(await pending).toEqual({ status: 'error', requestId: 'r1', kind: 'timeout', message: expect.any(String) as string, retryable: true });
  });

  it('a newer ask makes the older one stale', async () => {
    const provider = createScriptedProvider([hang, emit(genericCard)]);
    const s = createAskService({ provider, answerModel: 'm', core: t.core, prompt, logger });
    const first = s.ask('r1', 'q1');
    await vi.waitFor(() => expect(provider.calls).toHaveLength(1)); // r1 is in flight
    const second = s.ask('r2', 'q2');
    expect(await first).toEqual({ status: 'stale', requestId: 'r1' });
    expect(await second).toMatchObject({ status: 'ok', requestId: 'r2', usedFallback: false });
  });

  it('cancel() makes a request stale', async () => {
    const s = service([hang]);
    const first = s.ask('r1', 'q1');
    s.cancel('r1');
    expect(await first).toEqual({ status: 'stale', requestId: 'r1' });
  });

  it('maps no_data to no_wiki_data with the sync command', async () => {
    t.failNext('no_data');
    const result = await service([search('x')]).ask('r1', 'q');
    expect(result).toMatchObject({ status: 'error', kind: 'no_wiki_data', retryable: false });
    expect(result.status === 'error' && result.message).toContain('pnpm sync');
  });

  it('maps 401 to auth and 402 to no_credit', async () => {
    expect(await service([http(401)]).ask('r1', 'q')).toMatchObject({ kind: 'auth', retryable: true });
    expect(await service([http(402)]).ask('r1', 'q')).toMatchObject({ kind: 'no_credit' });
  });

  it('maps network errors as retryable', async () => {
    expect(await service([new TypeError('fetch failed')]).ask('r1', 'q')).toMatchObject({ kind: 'network', retryable: true });
  });

  it('sets usedFallback from the outcome', async () => {
    expect(await service([emit({ type: 'x' }), emit({ type: 'x' })]).ask('r1', 'q')).toMatchObject({ status: 'ok', usedFallback: true });
  });

  it('logs errors without the question, and degraded search once without the query', async () => {
    t.degrade();
    const s = service([search('secret query'), emit(genericCard), search('secret query'), emit(genericCard), http(500)]);
    await s.ask('r1', 'private question');
    await s.ask('r2', 'private question');
    await s.ask('r3', 'private question');
    expect(lines.filter(l => l.startsWith('I '))).toHaveLength(1);
    expect(lines.filter(l => l.startsWith('E '))).toHaveLength(1);
    expect(lines.join('\n')).not.toMatch(/secret query|private question/);
  });

  it('attaches pictures for card names that are fixture pages with a picture', async () => {
    const result = await service([emit(craftCard)]).ask('r1', 'How do I craft Rope?');
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(Object.keys(result.pictures).sort()).toEqual(['Rope', 'Science Machine']);
    expect(result.pictures.Rope).toEqual({
      src: expect.stringMatching(/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/) as string,
      width: 64, height: 64, pageTitle: 'Rope',
    });
  });

  it('gives the fallback card no pictures', async () => {
    const result = await service([emit({ type: 'nope' }), emit({ type: 'nope' })]).ask('r1', 'q');
    expect(result).toMatchObject({ status: 'ok', usedFallback: true, pictures: {} });
  });

  it('still returns the card when the picture lookup fails', async () => {
    const s = service([emit(craftCard)]);
    const pending = s.ask('r1', 'q');
    // emit_card runs no core call, so the next core call is getPictures.
    t.failNext('incompatible_data');
    const result = await pending;
    expect(result).toMatchObject({ status: 'ok', pictures: {} });
    expect(lines.filter(l => l.startsWith('E pictures failed'))).toHaveLength(1);
  });
});
