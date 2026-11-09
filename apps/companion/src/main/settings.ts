// data-model.md, Model Configuration. settings.json lives in Electron userData.
import fs from 'node:fs';
import path from 'node:path';
import { resolveGame, type GameOption } from '../shared/games.js';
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
  game?: string;
}

export interface PublicSettings {
  hasKey: boolean;
  answerModel: string;
  judgeModel: string;
  hotkey: string;
  disclosureAccepted: boolean;
}

export type Settings = Awaited<ReturnType<typeof createSettings>>;

function modelName(field: string, value: string | undefined, fallback: string): string {
  if (value === undefined) return fallback;
  if (value.trim() === '') throw new Error(`${field} must not be empty.`);
  return value.trim();
}

/** Async because safeStorage decrypts asynchronously; the stored key is decrypted once, here. */
export async function createSettings({ dir, secretStore, env }: { dir: string; secretStore: SecretStore; env: Record<string, string | undefined> }) {
  const file = path.join(dir, 'settings.json');
  const stored: StoredSettings = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) as StoredSettings : {};

  const answerModel = modelName('answerModel', env.GC_ANSWER_MODEL ?? stored.answerModel, DEFAULTS.answerModel);
  const judgeModel = modelName('judgeModel', env.GC_JUDGE_MODEL ?? stored.judgeModel, DEFAULTS.judgeModel);

  const write = () => {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(stored, null, 2)}\n`, { mode: 0o600 });
    fs.chmodSync(file, 0o600);
  };

  const encrypt = async (key: string) => {
    stored.apiKeyCiphertext = (await secretStore.encrypt(key)).toString('base64');
    write();
  };

  let storedKey: string | undefined;
  if (stored.apiKeyCiphertext && await secretStore.isAvailable()) {
    const { text, reEncrypt } = await secretStore.decrypt(Buffer.from(stored.apiKeyCiphertext, 'base64'));
    storedKey = text;
    if (reEncrypt) await encrypt(text);
  }

  // A key entered in the app wins over OLLAMA_API_KEY for the rest of the session.
  let entered: string | undefined;
  const apiKey = (): string | undefined => entered ?? (env.OLLAMA_API_KEY || undefined) ?? storedKey;

  return {
    async saveKey(key: string): Promise<{ ok: true } | { ok: false; keyState: 'no_keyring' }> {
      if (!await secretStore.isAvailable() || secretStore.backend() === 'basic_text') return { ok: false, keyState: 'no_keyring' };
      await encrypt(key);
      entered = key;
      return { ok: true };
    },
    /** Setup ends here, so the chosen game is saved with the disclosure (research R2). */
    acceptDisclosure(game: string): void {
      stored.game = resolveGame(game).id;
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
    game: (): GameOption => resolveGame(stored.game),
  };
}
