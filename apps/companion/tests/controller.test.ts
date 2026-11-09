import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createLogger } from '../src/log.js';
import { createController } from '../src/main/controller.js';
import { createHistory } from '../src/main/history.js';
import { createSettings } from '../src/main/settings.js';
import type { KeyCheckResult } from '../src/model/provider.js';
import { createScriptedProvider, type ScriptedTurn } from '../src/model/scripted.js';
import { createTestCore, type TestCore } from './helpers/fake-core.js';
import { fakeSecretStore } from './helpers/secret-store.js';
import { craftCard, emit, genericCard } from './helpers/turns.js';

let dir: string;
let t: TestCore;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-controller-'));
  t = createTestCore();
});
afterEach(() => {
  t.cleanup();
  fs.rmSync(dir, { recursive: true, force: true });
});

const KEYS: Record<string, KeyCheckResult> = { 'sk-good': 'valid', 'sk-other': 'valid', 'sk-broke': 'no_credit' };

async function controllerWith(env: NodeJS.ProcessEnv = {}) {
  const settings = await createSettings({ dir, secretStore: fakeSecretStore(), env });
  const used: string[] = [];
  const logger = createLogger({ sink: () => undefined });
  const controller = createController({
    settings, core: t.core, history: createHistory({ dir, logger }), prompt: { text: 'P' }, logger, hotkeyError: () => null, version: '1.2.3',
    providerFor: (key) => {
      used.push(key);
      return createScriptedProvider([], { keyCheck: KEYS[key] ?? 'invalid' });
    },
  });
  return { settings, controller, used };
}

describe('controller game (005 US1)', () => {
  it('I1: starts on DST with a one-entry list', async () => {
    const { controller } = await controllerWith();
    const state = await controller.appState();
    expect(state.game).toEqual({ id: 'dst', name: 'Don\'t Starve Together' });
    expect(state.games).toHaveLength(1);
  });

  it('saves DST for an unknown game id', async () => {
    const { controller } = await controllerWith();
    controller.acceptDisclosure('nope');
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'))).toMatchObject({ game: 'dst', disclosureAccepted: true });
  });
});

describe('controller.saveKey (US3)', () => {
  it('keeps the stored key when a new key is rejected', async () => {
    const { settings, controller } = await controllerWith();
    expect(await controller.saveKey('sk-good')).toEqual({ keyState: 'valid', message: null });
    expect(await controller.saveKey('sk-wrong')).toEqual({ keyState: 'invalid', message: null });
    expect(settings.apiKey()).toBe('sk-good');
    expect((await createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).apiKey()).toBe('sk-good');
  });

  it('stores a key that is valid but out of credit', async () => {
    const { settings, controller } = await controllerWith();
    expect((await controller.saveKey('sk-broke')).keyState).toBe('no_credit');
    expect(settings.apiKey()).toBe('sk-broke');
  });

  it('a key entered in the app replaces OLLAMA_API_KEY for the session', async () => {
    const { controller, used } = await controllerWith({ OLLAMA_API_KEY: 'invalid' });
    expect(used.at(-1)).toBe('invalid');
    expect((await controller.saveKey('sk-other')).keyState).toBe('valid');
    expect(used.at(-1)).toBe('sk-other'); // the ask service was rebuilt with the entered key
  });
});

/** A scripted controller for the history tests: no key needed, `calls` counts model turns. */
async function scriptedController(script: ScriptedTurn[]) {
  const settings = await createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
  const provider = createScriptedProvider(script);
  const logger = createLogger({ sink: () => undefined });
  const controller = createController({
    settings, core: t.core, history: createHistory({ dir, logger }), prompt: { text: 'P' }, logger, hotkeyError: () => null, version: '1.2.3',
    providerFor: () => provider, scripted: true,
  });
  return { controller, provider };
}

const hang: ScriptedTurn = signal => new Promise((_, reject) => {
  signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
});
const http = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

describe('controller history (007 US1)', () => {
  it('records an ok answer, including a follow-up, newest first', async () => {
    const { controller } = await scriptedController([emit(craftCard), emit(genericCard)]);
    expect(await controller.ask('r1', '  Làm Rope cần gì? ')).toMatchObject({ status: 'ok' });
    expect(await controller.ask('r2', 'Kiếm Cut Grass ở đâu?')).toMatchObject({ status: 'ok' });
    expect(controller.listHistory()).toEqual([
      { question: 'Kiếm Cut Grass ở đâu?', answeredAt: expect.any(String) as string },
      { question: 'Làm Rope cần gì?', answeredAt: expect.any(String) as string },
    ]);
  });

  it('records a fallback card too (research R2)', async () => {
    const { controller } = await scriptedController([emit({ type: 'nope' }), emit({ type: 'nope' })]);
    expect(await controller.ask('r1', 'q')).toMatchObject({ status: 'ok', usedFallback: true });
    expect(controller.listHistory()).toHaveLength(1);
  });

  it('does not record errors, timeouts or replaced requests (FR-007)', async () => {
    const { controller, provider } = await scriptedController([http(500), hang, hang, emit(genericCard)]);
    expect(await controller.ask('r1', 'error')).toMatchObject({ status: 'error' });

    vi.useFakeTimers();
    try {
      const timedOut = controller.ask('r2', 'timeout');
      await vi.advanceTimersByTimeAsync(40_000);
      expect(await timedOut).toMatchObject({ status: 'error', kind: 'timeout' });
    }
    finally {
      vi.useRealTimers();
    }

    const replaced = controller.ask('r3', 'replaced');
    await vi.waitFor(() => expect(provider.calls).toHaveLength(3)); // r3 holds the second hang
    expect(await controller.ask('r4', 'kept')).toMatchObject({ status: 'ok' });
    expect(await replaced).toEqual({ status: 'stale', requestId: 'r3' });
    expect(controller.listHistory().map(e => e.question)).toEqual(['kept']);
  });
});

describe('controller history (007 US2)', () => {
  it('opens a saved card with pictures and no model call (SC-002)', async () => {
    const { controller, provider } = await scriptedController([emit(craftCard)]);
    await controller.ask('r1', 'Làm Rope cần gì?');
    const turns = provider.calls.length;
    const opened = await controller.openHistory('làm rope cần gì?');
    expect(opened).toMatchObject({ status: 'ok', question: 'Làm Rope cần gì?', card: craftCard, answeredAt: expect.any(String) as string });
    expect(opened.status === 'ok' && Object.keys(opened.pictures)).toContain('Rope');
    expect(provider.calls).toHaveLength(turns);
  });

  it('opening an entry does not move it to the top', async () => {
    const { controller } = await scriptedController([emit(craftCard), emit(genericCard)]);
    await controller.ask('r1', 'old');
    await controller.ask('r2', 'new');
    await controller.openHistory('old');
    expect(controller.listHistory().map(e => e.question)).toEqual(['new', 'old']);
  });

  it('returns missing for an unknown question', async () => {
    const { controller } = await scriptedController([]);
    expect(await controller.openHistory('nope')).toEqual({ status: 'missing' });
  });

  it('a failed picture lookup still opens the card', async () => {
    const { controller } = await scriptedController([emit(craftCard)]);
    await controller.ask('r1', 'q');
    t.failNext('incompatible_data');
    expect(await controller.openHistory('q')).toMatchObject({ status: 'ok', pictures: {} });
  });

  it('a failed "Ask again" leaves the stored entry unchanged', async () => {
    const { controller } = await scriptedController([emit(craftCard), http(500)]);
    await controller.ask('r1', 'q');
    const before = controller.listHistory();
    expect(await controller.ask('r2', 'q')).toMatchObject({ status: 'error' });
    expect(controller.listHistory()).toEqual(before);
  });
});

describe('controller history (007 FR-011)', () => {
  it('clearHistory empties the current game', async () => {
    const { controller } = await scriptedController([emit(genericCard)]);
    await controller.ask('r1', 'q');
    controller.clearHistory();
    expect(controller.listHistory()).toEqual([]);
    expect(await controller.openHistory('q')).toEqual({ status: 'missing' });
  });
});

describe('controller history (007 US3)', () => {
  it('keys history by the current game', async () => {
    const { controller } = await scriptedController([emit(genericCard)]);
    await controller.ask('r1', 'q');
    const stored = JSON.parse(fs.readFileSync(path.join(dir, 'history.json'), 'utf8')) as { games: Record<string, unknown[]> };
    expect(Object.keys(stored.games)).toEqual(['dst']);
  });
});
