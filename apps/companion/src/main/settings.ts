// data-model.md, Model Configuration. settings.json lives in Electron userData.
import fs from 'node:fs';
import path from 'node:path';
import type { SecretStore } from './secret-store.js';

export const DEFAULTS = {
  provider: 'ollama-cloud',
  answerModel: 'gemma4:31b',
  judgeModel: 'gpt-oss:120b',
  hotkey: 'CommandOrControl+Shift+Space',
} as const;

interface StoredSettings {
  provider?: string;
  answerModel?: string;
  judgeModel?: string;
  hotkey?: string;
  apiKeyCiphertext?: string;
  disclosureAccepted?: boolean;
}

export interface PublicSettings {
  hasKey: boolean;
  answerModel: string;
  judgeModel: string;
  hotkey: string;
  disclosureAccepted: boolean;
}

export type Settings = ReturnType<typeof createSettings>;

function modelName(field: string, value: string | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  if (value.trim() === '') throw new Error(`${field} must not be empty.`);
  return value.trim();
}

export function createSettings({ dir, secretStore, env }: { dir: string; secretStore: SecretStore; env: Record<string, string | undefined> }) {
  const file = path.join(dir, 'settings.json');
  const stored: StoredSettings = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as StoredSettings : {};

  const answerModel = modelName('answerModel', env.GC_ANSWER_MODEL ?? stored.answerModel, DEFAULTS.answerModel);
  const judgeModel = modelName('judgeModel', env.GC_JUDGE_MODEL ?? stored.judgeModel, DEFAULTS.judgeModel);

  const write = () => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 });
    fs.chmodSync(file, 0o600);
  };

  // A key entered in the app wins over OLLAMA_API_KEY for the rest of the session.
  let entered: string | undefined;
  const apiKey = (): string | undefined => {
    if (entered) return entered;
    if (env.OLLAMA_API_KEY) return env.OLLAMA_API_KEY;
    if (!stored.apiKeyCiphertext || !secretStore.isAvailable()) return undefined;
    return secretStore.decrypt(Buffer.from(stored.apiKeyCiphertext, 'base64'));
  };

  return {
    saveKey(key: string): { ok: true } | { ok: false; keyState: 'no_keyring' } {
      if (!secretStore.isAvailable() || secretStore.backend() === 'basic_text') return { ok: false, keyState: 'no_keyring' };
      stored.apiKeyCiphertext = secretStore.encrypt(key).toString('base64');
      write();
      entered = key;
      return { ok: true };
    },
    acceptDisclosure(): void {
      stored.disclosureAccepted = true;
      write();
    },
    publicState(): PublicSettings {
      return {
        hasKey: apiKey() !== undefined,
        answerModel,
        judgeModel,
        hotkey: stored.hotkey ?? DEFAULTS.hotkey,
        disclosureAccepted: stored.disclosureAccepted === true,
      };
    },
    apiKey,
    answerModel: () => answerModel,
    judgeModel: () => judgeModel,
    hotkey: () => stored.hotkey ?? DEFAULTS.hotkey,
  };
}
