import { describe, expect, it, vi } from 'vitest';
import { WikiCoreError } from '@gaming-companion/core';
import { call, connect, createFakeCore, text } from './fake-core.js';

const tools = [
  { name: 'search_wiki', args: { query: 'boards' } },
  { name: 'get_wiki_page', args: { title: 'Boards' } },
] as const;

function throwingCore(err: unknown) {
  let failed = false;
  // Fails the first call only, so the following call shows the server is still up.
  const once = <T>(ok: T) => () => {
    if (failed) return Promise.resolve(ok);
    failed = true;
    return Promise.reject(err instanceof Error ? err : new Error(String(err)));
  };
  return createFakeCore({
    search: once({ results: [], degraded: false }),
    getPage: once({ status: 'not_found' as const, suggestions: [] }),
  });
}

describe.each(tools)('$name errors', ({ name, args }) => {
  const coreErrors = [
    new WikiCoreError('no_data', 'No wiki data found. Run `pnpm sync` first.'),
    new WikiCoreError('incompatible_data', 'Wiki data is incompatible (schema). Run `pnpm sync --rebuild`.'),
    new WikiCoreError('invalid_query', 'The search query is empty.'),
  ];

  it.each(coreErrors)('passes the core $code message through', async (err) => {
    const client = await connect(throwingCore(err));
    const result = await call(client, name, args);
    expect(result.isError).toBe(true);
    expect(text(result)).toBe(err.message);
    expect((await call(client, name, args)).isError).toBeFalsy();
  });

  it('names pnpm sync for no_data', async () => {
    const result = await call(await connect(throwingCore(coreErrors[0])), name, args);
    expect(text(result)).toContain('pnpm sync');
  });

  it('hides unexpected error details', async () => {
    const stderr = vi.spyOn(console, 'error').mockImplementation(() => {});
    const client = await connect(throwingCore(new Error('boom')));
    const result = await call(client, name, args);
    expect(result.isError).toBe(true);
    expect(text(result)).toBe('Internal error while reading the wiki. See server logs.');
    expect(text(result)).not.toContain('boom');
    expect(stderr).toHaveBeenCalled();
    stderr.mockRestore();
    expect((await call(client, name, args)).isError).toBeFalsy();
  });
});

describe('invalid input', () => {
  it.each([
    { name: 'search_wiki', args: { query: '   ' } },
    { name: 'search_wiki', args: { query: 'boards', k: 0 } },
    { name: 'search_wiki', args: { query: 'boards', k: 11 } },
    { name: 'get_wiki_page', args: { title: '' } },
  ])('$name $args is rejected without calling the core', async ({ name, args }) => {
    const core = createFakeCore();
    const client = await connect(core);
    const result = await call(client, name, args);
    expect(result.isError).toBe(true);
    expect(core.searchCalls).toEqual([]);
    expect(core.getPageCalls).toEqual([]);
    const valid = name === 'search_wiki' ? { query: 'boards' } : { title: 'Boards' };
    expect((await call(client, name, valid)).isError).toBeFalsy();
  });
});
