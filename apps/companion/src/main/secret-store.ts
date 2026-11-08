// Research R9: the key is encrypted with safeStorage. Tests use an in-memory store.
import { safeStorage } from 'electron';

export interface SecretStore {
  isAvailable(): boolean;
  /** On Linux, "basic_text" means no keyring, so the key must not be stored. */
  backend(): string;
  encrypt(text: string): Buffer;
  decrypt(buf: Buffer): string;
}

export const electronSecretStore: SecretStore = {
  isAvailable: () => safeStorage.isEncryptionAvailable(),
  backend: () => (process.platform === 'linux' ? safeStorage.getSelectedStorageBackend() : 'os'),
  encrypt: text => safeStorage.encryptString(text),
  decrypt: buf => safeStorage.decryptString(buf),
};
