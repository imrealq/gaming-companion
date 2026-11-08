import { describe, expect, it } from 'vitest';
import { connect, createFakeCore } from './fake-core.js';

describe('tools/list', async () => {
  const { tools } = await (await connect(createFakeCore())).listTools();
  const byName = new Map(tools.map(t => [t.name, t]));

  it('lists exactly both tools with input and output schemas', () => {
    expect([...byName.keys()].sort()).toEqual(['get_wiki_page', 'search_wiki']);
    for (const tool of tools) {
      expect(tool.inputSchema).toBeDefined();
      expect(tool.outputSchema).toBeDefined();
    }
  });

  it('search_wiki description carries the answering rules', () => {
    const description = byName.get('search_wiki')?.description ?? '';
    for (const phrase of ['English', 'only from the returned', 'url', 'player\'s language', 'degraded', '/DST']) {
      expect(description).toContain(phrase);
    }
  });

  it('get_wiki_page description mentions hasMore and search_wiki', () => {
    const description = byName.get('get_wiki_page')?.description ?? '';
    expect(description).toContain('hasMore');
    expect(description).toContain('search_wiki');
  });

  it('both tools are annotated read-only and closed-world', () => {
    for (const tool of tools) {
      expect(tool.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      });
    }
  });
});
