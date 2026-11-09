import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  it('stores the key as ciphertext with mode 0600 and reads it back', async () => {
    const s = await createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
    expect(await s.saveKey('sk-plain-1')).toEqual({ ok: true });
    const raw = fs.readFileSync(file(), 'utf8');
    expect(raw).not.toContain('sk-plain-1');
    expect(typeof read().apiKeyCiphertext).toBe('string');
    expect(fs.statSync(file()).mode & 0o777).toBe(0o600);

    const again = await createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
    expect(again.apiKey()).toBe('sk-plain-1');
    expect(again.publicState().hasKey).toBe(true);
  });

  it('refuses to store the key without a real keyring', async () => {
    for (const store of [fakeSecretStore({ available: false }), fakeSecretStore({ backend: 'basic_text' })]) {
      const s = await createSettings({ dir, secretStore: store, env: {} });
      expect(await s.saveKey('sk-x')).toEqual({ ok: false, keyState: 'no_keyring' });
      expect(fs.existsSync(file())).toBe(false);
    }
  });

  it('uses OLLAMA_API_KEY from the environment and never writes it', async () => {
    const s = await createSettings({ dir, secretStore: fakeSecretStore(), env: { OLLAMA_API_KEY: 'sk-env-7' } });
    expect(s.apiKey()).toBe('sk-env-7');
    s.acceptDisclosure('dst');
    expect(fs.readFileSync(file(), 'utf8')).not.toContain('sk-env-7');
  });

  it('has the documented defaults', async () => {
    const s = await createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
    expect(s.answerModel()).toBe('gemma4:31b');
    expect(s.judgeModel()).toBe('gpt-oss:120b');
    expect(s.hotkey()).toBe('CommandOrControl+Shift+Space');
    expect(s.apiKey()).toBeUndefined();
    expect(s.publicState()).toMatchObject({ hasKey: false, disclosureAccepted: false });
  });

  it('lets GC_ANSWER_MODEL and GC_JUDGE_MODEL override stored models', async () => {
    fs.writeFileSync(file(), JSON.stringify({ answerModel: 'stored-a', judgeModel: 'stored-j' }));
    expect((await createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).answerModel()).toBe('stored-a');
    const s = await createSettings({ dir, secretStore: fakeSecretStore(), env: { GC_ANSWER_MODEL: 'env-a', GC_JUDGE_MODEL: 'env-j' } });
    expect(s.answerModel()).toBe('env-a');
    expect(s.judgeModel()).toBe('env-j');
  });

  it('rejects empty model names', async () => {
    fs.writeFileSync(file(), JSON.stringify({ answerModel: '  ' }));
    await expect(createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).rejects.toThrow(/answerModel/);
    fs.rmSync(file());
    await expect(createSettings({ dir, secretStore: fakeSecretStore(), env: { GC_JUDGE_MODEL: '' } })).rejects.toThrow(/judgeModel/);
  });

  it('remembers the accepted disclosure', async () => {
    (await createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).acceptDisclosure('dst');
    expect((await createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).publicState().disclosureAccepted).toBe(true);
  });

  it('I2: saves the game with the disclosure and reads it back', async () => {
    (await createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).acceptDisclosure('dst');
    expect(read().game).toBe('dst');
    expect((await createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).game().id).toBe('dst');
  });

  it('I3: resolves a missing or unknown game to DST', async () => {
    expect((await createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).game()).toEqual({ id: 'dst', name: 'Don\'t Starve Together' });
    fs.writeFileSync(file(), JSON.stringify({ game: 'nope' }));
    expect((await createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).game().id).toBe('dst');
  });

  it('stores the key again when the keyring asks for re-encryption', async () => {
    await (await createSettings({ dir, secretStore: fakeSecretStore(), env: {} })).saveKey('sk-rotate');
    for (const reEncrypt of [false, true]) {
      const store = fakeSecretStore({ reEncrypt });
      const encrypt = vi.spyOn(store, 'encrypt');
      const s = await createSettings({ dir, secretStore: store, env: {} });
      expect(s.apiKey()).toBe('sk-rotate');
      expect(encrypt).toHaveBeenCalledTimes(reEncrypt ? 1 : 0);
    }
    expect(fs.readFileSync(file(), 'utf8')).not.toContain('sk-rotate');
  });

  it('never puts the key in publicState', async () => {
    const s = await createSettings({ dir, secretStore: fakeSecretStore(), env: {} });
    await s.saveKey('sk-hidden-9');
    expect(JSON.stringify(s.publicState())).not.toContain('sk-hidden-9');
  });
});
