import type { SecretStore } from '../../src/main/secret-store.js';

/** Reversible fake "encryption" so tests can check that plaintext never hits the disk. */
export function fakeSecretStore(options: { available?: boolean; backend?: string } = {}): SecretStore {
  return {
    isAvailable: () => options.available ?? true,
    backend: () => options.backend ?? 'gnome_libsecret',
    encrypt: text => Buffer.from([...Buffer.from(text, 'utf8')].map(b => b ^ 0x5a)),
    decrypt: buf => Buffer.from([...buf].map(b => b ^ 0x5a)).toString('utf8'),
  };
}
