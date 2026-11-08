import { afterEach, describe, expect, it } from 'vitest';
import { createLogger } from '../src/log.js';

const saved = process.env.OLLAMA_API_KEY;
afterEach(() => {
  if (saved === undefined) delete process.env.OLLAMA_API_KEY;
  else process.env.OLLAMA_API_KEY = saved;
});

describe('createLogger', () => {
  it('redacts Bearer tokens and the OLLAMA_API_KEY value', () => {
    process.env.OLLAMA_API_KEY = 'env-key-42';
    const lines: string[] = [];
    const logger = createLogger({ sink: line => lines.push(line) });
    logger.error('request failed', 'Authorization: Bearer abc.def-123 and env-key-42');
    logger.info('used env-key-42');
    expect(lines).toHaveLength(2);
    expect(lines.join('\n')).not.toContain('abc.def-123');
    expect(lines.join('\n')).not.toContain('env-key-42');
    expect(lines[0]).toContain('[redacted]');
    expect(lines[0]).toContain('ERROR');
    expect(lines[1]).toContain('INFO');
  });

  it('redacts extra secrets it is given', () => {
    const lines: string[] = [];
    const logger = createLogger({ sink: line => lines.push(line), secrets: () => ['sk-test-123'] });
    logger.error('oops sk-test-123');
    expect(lines[0]).not.toContain('sk-test-123');
  });
});
