// FR-011: the key never appears in log lines, IPC responses or AskResult.message.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLogger } from '../src/log.js';
import { createController } from '../src/main/controller.js';
import { createHistory } from '../src/main/history.js';
import { registerIpc, type IpcLike } from '../src/main/ipc.js';
import { createSettings } from '../src/main/settings.js';
import { createScriptedProvider } from '../src/model/scripted.js';
import { createTestCore, type TestCore } from './helpers/fake-core.js';
import { fakeSecretStore } from './helpers/secret-store.js';

const KEY = 'sk-test-123';
let t: TestCore;
let dir: string;
beforeEach(() => {
  t = createTestCore();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-secrets-'));
});
afterEach(() => {
  t.cleanup();
  fs.rmSync(dir, { recursive: true, force: true });
});

function recorder() {
  const handlers = new Map<string, (event: unknown, ...args: unknown[]) => unknown>();
  const ipc: IpcLike = {
    handle: (channel, fn) => handlers.set(channel, fn),
    on: (channel, fn) => handlers.set(channel, fn),
  };
  const responses: unknown[] = [];
  const invoke = async (channel: string, payload?: unknown) => {
    const response = await handlers.get(channel)!({}, payload);
    responses.push(response);
    return response;
  };
  return { ipc, invoke, responses };
}

describe('secrets', () => {
  it('never leaks the key through logs, IPC or messages', async () => {
    const lines: string[] = [];
    const settings = await createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
    const logger = createLogger({ sink: line => lines.push(line), secrets: () => [settings.apiKey()] });
    const leak = Object.assign(new Error(`HTTP 401 Unauthorized: Authorization: Bearer ${KEY}`), { status: 401 });
    const provider = createScriptedProvider([leak], { keyCheck: 'valid' });
    const controller = createController({
      settings, core: t.core, history: createHistory({ dir, logger }), prompt: { text: 'P' }, logger, providerFor: () => provider, hotkeyError: () => null, version: '1.2.3',
    });
    const r = recorder();
    registerIpc(r.ipc, {
      appState: () => controller.appState(),
      saveKey: key => controller.saveKey(key),
      acceptDisclosure: game => controller.acceptDisclosure(game),
      ask: (id, q) => controller.ask(id, q),
      cancel: id => controller.cancel(id),
      listHistory: () => controller.listHistory(),
      openHistory: q => controller.openHistory(q),
      clearHistory: () => controller.clearHistory(),
      hide: () => undefined, pin: () => undefined, unpin: () => undefined,
    });

    expect(await r.invoke('settings:saveKey', { apiKey: KEY })).toEqual({ keyState: 'valid', message: null });
    const result = await r.invoke('question:ask', { requestId: 'r1', question: 'Làm Rope cần gì?' });
    expect(result).toMatchObject({ status: 'error', kind: 'auth' });
    await r.invoke('app:state');
    await r.invoke('history:list');
    await r.invoke('history:open', { question: 'Làm Rope cần gì?' });

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.join('\n')).not.toContain(KEY);
    expect(JSON.stringify(r.responses)).not.toContain(KEY);
    expect(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8')).not.toContain(KEY);
  });
});
