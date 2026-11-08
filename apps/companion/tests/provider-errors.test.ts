import { describe, expect, it } from 'vitest';
import { classifyProviderError } from '../src/model/errors.js';

function httpError(status: number, body = ''): Error {
  return Object.assign(new Error(`HTTP ${status}: ${body}`), { status });
}
function abortError(): Error {
  return Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
}
const notTimedOut = { timedOut: false };

describe('classifyProviderError', () => {
  it('maps 401 to auth', () => {
    expect(classifyProviderError(httpError(401), notTimedOut).kind).toBe('auth');
  });

  it('maps 402 and credit/quota 403/429 to no_credit', () => {
    expect(classifyProviderError(httpError(402), notTimedOut).kind).toBe('no_credit');
    expect(classifyProviderError(httpError(403, 'insufficient credit'), notTimedOut).kind).toBe('no_credit');
    expect(classifyProviderError(httpError(429, 'weekly quota exceeded'), notTimedOut).kind).toBe('no_credit');
    expect(classifyProviderError(httpError(429, 'billing required'), notTimedOut).kind).toBe('no_credit');
    expect(classifyProviderError(httpError(429, 'slow down'), notTimedOut).kind).toBe('network');
  });

  it('separates timeout from cancellation', () => {
    expect(classifyProviderError(abortError(), { timedOut: true }).kind).toBe('timeout');
    expect(classifyProviderError(abortError(), notTimedOut).kind).toBe('cancelled');
  });

  it('maps fetch failures and anything else to network', () => {
    expect(classifyProviderError(new TypeError('fetch failed'), notTimedOut).kind).toBe('network');
    expect(classifyProviderError(new Error('connect ECONNREFUSED 1.2.3.4'), notTimedOut).kind).toBe('network');
    expect(classifyProviderError(new Error('getaddrinfo ENOTFOUND ollama.com'), notTimedOut).kind).toBe('network');
    expect(classifyProviderError(new Error('weird'), notTimedOut).kind).toBe('network');
    expect(classifyProviderError('string', notTimedOut).kind).toBe('network');
  });

  it('never includes the API key in the message', () => {
    for (const status of [401, 402, 500]) {
      const { message } = classifyProviderError(httpError(status, 'Authorization: Bearer sk-secret-1'), notTimedOut);
      expect(message).not.toContain('sk-secret-1');
      expect(message.length).toBeGreaterThan(0);
    }
  });
});
