import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, text } from './fake-core.js';

// Spawns the real server against the real core with no synced data (research R10).
describe('stdio server', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-mcp-empty-'));
  const client = new Client({ name: 'stdio-test', version: '0.0.0' });

  beforeAll(async () => {
    await client.connect(new StdioClientTransport({
      command: process.execPath,
      args: ['--import', 'tsx', 'src/main.ts'],
      cwd: path.resolve(import.meta.dirname, '..'),
      env: { ...process.env, GC_DATA_DIR: dataDir, GC_RETRIEVER: 'fixture' },
      stderr: 'pipe',
    }));
  }, 30_000);

  afterAll(async () => {
    await client.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  it('lists both tools, reports missing data, and keeps serving', async () => {
    const first = await client.listTools();
    expect(first.tools.map(t => t.name).sort()).toEqual(['get_wiki_page', 'search_wiki']);

    const result = await call(client, 'search_wiki', { query: 'boards' });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain('pnpm sync');

    const second = await client.listTools();
    expect(second.tools).toHaveLength(2);
  });
});
