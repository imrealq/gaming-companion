import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { MAX_QUERY_LENGTH, type WikiCore } from '@gaming-companion/core';
import { errorResult, okResult } from './tool-result.js';

// Copied verbatim from contracts/mcp-tools.md.
const DESCRIPTION = `Search the Don't Starve Together wiki and return ranked passages.

1. The wiki is in English. Translate the player's question into a short English query that uses in-game names (for example "craft boards"), even if the player wrote in another language.
2. Answer only from the returned passages, or from pages read with \`get_wiki_page\`. If they do not contain the answer, tell the player the wiki does not cover it. Do not fill gaps from memory.
3. Cite the \`url\` of each page you use, and reply in the player's language.
4. If \`degraded\` is true, results come from keyword search only and may miss relevant pages.
5. A title ending in \`/DST\` (for example \`Deerclops/DST\`) is the wiki's page for the Don't Starve Together version. Pass it unchanged to \`get_wiki_page\`, but drop the suffix when you name the topic to the player.`;

const inputSchema = {
  query: z.string().trim().min(1).max(MAX_QUERY_LENGTH),
  k: z.number().int().min(1).max(10).default(5),
};

const outputSchema = {
  status: z.enum(['ok', 'no_results']),
  query: z.string(),
  degraded: z.boolean(),
  results: z.array(z.object({
    rank: z.number().int().min(1),
    title: z.string(),
    section: z.string(),
    excerpt: z.string(),
    url: z.string(),
  })),
};

export function registerSearchWiki(server: McpServer, core: WikiCore): void {
  server.registerTool('search_wiki', {
    title: 'Search DST wiki',
    description: DESCRIPTION,
    inputSchema,
    outputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async ({ query, k }) => {
    try {
      const { results, degraded } = await core.retriever.search(query, { k });
      return okResult({
        status: results.length > 0 ? 'ok' : 'no_results',
        query,
        degraded,
        // Core order, unfiltered (Constitution III).
        results: results.map(({ excerpt, metadata }) => ({
          rank: metadata.rank,
          title: metadata.title,
          section: metadata.section,
          excerpt,
          url: metadata.url,
        })),
      });
    }
    catch (err) {
      return errorResult(err);
    }
  });
}
