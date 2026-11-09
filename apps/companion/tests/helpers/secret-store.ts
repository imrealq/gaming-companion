import type { SecretStore } from '../../src/main/secret-store.js';

const xor = (buf: Buffer) => Buffer.from([...buf].map(b => b ^ 0x5a));

/** Reversible fake "encryption" so tests can check that plaintext never hits the disk. */
export function fakeSecretStore(options: { available?: boolean; backend?: string; reEncrypt?: boolean } = {}): SecretStore {
  return {
    isAvailable: () => Promise.resolve(options.available ?? true),
    backend: () => options.backend ?? 'gnome_libsecret',
    encrypt: text => Promise.resolve(xor(Buffer.from(text, 'utf8'))),
    decrypt: buf => Promise.resolve({ text: xor(buf).toString('utf8'), reEncrypt: options.reEncrypt ?? false }),
  };
}
