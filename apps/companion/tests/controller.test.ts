import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '../src/log.js';
import { createController } from '../src/main/controller.js';
import { createSettings } from '../src/main/settings.js';
import type { KeyCheckResult } from '../src/model/provider.js';
import { createScriptedProvider } from '../src/model/scripted.js';
import { createTestCore, type TestCore } from './helpers/fake-core.js';
import { fakeSecretStore } from './helpers/secret-store.js';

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
  const controller = createController({
    settings, core: t.core, prompt: { text: 'P' }, logger: createLogger({ sink: () => undefined }), hotkeyError: () => null, version: '1.2.3',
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
