import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { WikiCore } from '@gaming-companion/core';
import { errorResult, okResult } from './tool-result.js';

// Copied verbatim from contracts/mcp-tools.md.
const DESCRIPTION = `Read a Don't Starve Together wiki page by title. Use a \`title\` from \`search_wiki\` results. Content is plain text, at most 20,000 characters. If \`hasMore\` is true, the page continues beyond that point; use \`search_wiki\` to find the later sections. If the page is not found, \`suggestions\` lists close titles. The answering rules of \`search_wiki\` apply.`;

const inputSchema = {
  title: z.string().trim().min(1),
};

// The SDK takes an object shape, so fields of both shapes are optional (contracts/mcp-tools.md).
const outputSchema = {
  status: z.enum(['found', 'not_found']),
  title: z.string().optional(),
  url: z.string().optional(),
  content: z.string().optional(),
  hasMore: z.boolean().optional(),
  resolvedFrom: z.string().optional(),
  suggestions: z.array(z.string()).optional(),
};

export function registerGetWikiPage(server: McpServer, core: WikiCore): void {
  server.registerTool('get_wiki_page', {
    title: 'Read DST wiki page',
    description: DESCRIPTION,
    inputSchema,
    outputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ title }) => {
    try {
      const result = await core.pages.getPage(title);
      if (result.status === 'not_found') {
        return okResult({ status: 'not_found', title, suggestions: result.suggestions });
      }
      const { page } = result;
      return okResult({
        status: 'found',
        title: page.title,
        url: page.url,
        content: page.content,
        hasMore: page.truncated,
        ...(page.resolvedFrom ? { resolvedFrom: page.resolvedFrom } : {}),
      });
    }
    catch (err) {
      return errorResult(err);
    }
  });
}
