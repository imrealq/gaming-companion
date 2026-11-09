// Research R9: the key is encrypted with safeStorage. Tests use an in-memory store.
import { safeStorage } from 'electron';

export interface SecretStore {
  isAvailable(): Promise<boolean>;
  /** On Linux, "basic_text" means no keyring, so the key must not be stored. */
  backend(): string;
  encrypt(text: string): Promise<Buffer>;
  /** `reEncrypt` is true when the keyring rotated its key and the text should be stored again. */
  decrypt(buf: Buffer): Promise<{ text: string; reEncrypt: boolean }>;
}

export const electronSecretStore: SecretStore = {
  isAvailable: () => safeStorage.isAsyncEncryptionAvailable(),
  backend: () => (process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : 'os'),
  encrypt: text => safeStorage.encryptStringAsync(text),
  decrypt: async (buf) => {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(buf);
    return { text: result, reEncrypt: shouldReEncrypt };
  },
};
