import { createRequire } from 'node:module';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { WikiCore } from '@gaming-companion/core';
import { registerGetWikiPage } from './get-wiki-page.js';
import { registerSearchWiki } from './search-wiki.js';

const { version } = createRequire(import.meta.url)('../package.json') as { version: string };

export function createServer(core: WikiCore): McpServer {
  const server = new McpServer({ name: 'dst-wiki', version });
  registerSearchWiki(server, core);
  registerGetWikiPage(server, core);
  return server;
}
