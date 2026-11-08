import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSettings } from '../src/main/settings.js';
import { fakeSecretStore } from './helpers/secret-store.js';

let dir: string;
const file = () => path.join(dir, 'settings.json');
const read = () => JSON.parse(fs.readFileSync(file(), 'utf8')) as Record<string, unknown>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-settings-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('createSettings', () => {
  it('stores the key as ciphertext with mode 0600 and reads it back', () => {
    const s = createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
    expect(s.saveKey('sk-plain-1')).toEqual({ ok: true });
    const raw = fs.readFileSync(file(), 'utf8');
    expect(raw).not.toContain('sk-plain-1');
    expect(typeof read().apiKeyCiphertext).toBe('string');
    expect(fs.statSync(file()).mode & 0o777).toBe(0o600);

    const again = createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
    expect(again.apiKey()).toBe('sk-plain-1');
    expect(again.publicState().hasKey).toBe(true);
  });

  it('refuses to store the key without a real keyring', () => {
    for (const store of [fakeSecretStore({ available: false }), fakeSecretStore({ backend: 'basic_text' })]) {
      const s = createSettings({ dir, secretStore: store, env: {} });
      expect(s.saveKey('sk-x')).toEqual({ ok: false, keyState: 'no_keyring' });
      expect(fs.existsSync(file())).toBe(false);
    }
  });

  it('uses OLLAMA_API_KEY from the environment and never writes it', () => {
    const s = createSettings({ dir, secretStore: fakeSecretStore(), env: { OLLAMA_API_KEY: 'sk-env-7' } });
    expect(s.apiKey()).toBe('sk-env-7');
    s.acceptDisclosure();
    expect(fs.readFileSync(file(), 'utf8')).not.toContain('sk-env-7');
  });

  it('has the documented defaults', () => {
    const s = createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
    expect(s.answerModel()).toBe('gpt-oss:120b');
    expect(s.judgeModel()).toBe('deepseek-v3.1:671b');
    expect(s.hotkey()).toBe('CommandOrControl+Shift+Space');
    expect(s.apiKey()).toBeUndefined();
    expect(s.publicState()).toMatchObject({ hasKey: false, disclosureAccepted: false });
  });

  it('lets GC_ANSWER_MODEL and GC_JUDGE_MODEL override stored models', () => {
    fs.writeFileSync(file(), JSON.stringify({ answerModel: 'stored-a', judgeModel: 'stored-j' }));
    expect(createSettings({ dir, secretStore: fakeSecretStore(), env: {} }).answerModel()).toBe('stored-a');
    const s = createSettings({ dir, secretStore: fakeSecretStore(), env: { GC_ANSWER_MODEL: 'env-a', GC_JUDGE_MODEL: 'env-j' } });
    expect(s.answerModel()).toBe('env-a');
    expect(s.judgeModel()).toBe('env-j');
  });

  it('rejects empty model names', () => {
    fs.writeFileSync(file(), JSON.stringify({ answerModel: '  ' }));
    expect(() => createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).toThrow(/answerModel/);
    fs.rmSync(file());
    expect(() => createSettings({ dir, secretStore: fakeSecretStore(), env: { GC_JUDGE_MODEL: '' } })).toThrow(/judgeModel/);
  });

  it('remembers the accepted disclosure', () => {
    createSettings({ dir, secretStore: fakeSecretStore(), env: {} }).acceptDisclosure();
    expect(createSettings({ dir, secretStore: fakeSecretStore(), env: {} }).publicState().disclosureAccepted).toBe(true);
  });

  it('never puts the key in publicState', () => {
    const s = createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
    s.saveKey('sk-hidden-9');
    expect(JSON.stringify(s.publicState())).not.toContain('sk-hidden-9');
  });
});
