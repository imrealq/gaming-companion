// contracts/model-and-retrieval.md, Tools. Formatting only: ranking belongs to the core (Constitution III).
import { WikiCoreError, type WikiCore } from '@gaming-companion/core';
import { tool } from '@langchain/core/tools';
import { z } from 'zod';
import { EMIT_CARD_PARAMS } from './card-schema.js';
import type { Passage } from './types.js';

const SEARCH_K = 5;
const PAGE_LIMIT = 6_000;

export interface ToolCollector {
  passages: Passage[];
  degraded: boolean;
}

function collect(collector: ToolCollector, passage: Passage): void {
  if (!collector.passages.some(p => p.url === passage.url && p.section === passage.section)) {
    collector.passages.push(passage);
  }
}

/** `invalid_query` goes back to the model so it can fix the query; other core errors propagate. */
async function asToolText(run: () => Promise<string>): Promise<string> {
  try {
    return await run();
  }
  catch (err) {
    if (err instanceof WikiCoreError && err.code === 'invalid_query') return `invalid_query: ${err.message}`;
    throw err;
  }
}

export function createWikiTools(core: Pick<WikiCore, 'retriever' | 'pages'>, collector: ToolCollector) {
  const searchWiki = tool(({ query }) => asToolText(async () => {
    const { results, degraded } = await core.retriever.search(query, { k: SEARCH_K });
    if (degraded) collector.degraded = true;
    if (results.length === 0) return 'No results. Try another spelling or a related English name.';
    return results.map(({ excerpt, metadata: m }) => {
      collect(collector, { title: m.title, section: m.section, excerpt, url: m.url });
      return `[${m.section ? `${m.title} › ${m.section}` : m.title}] ${excerpt} (${m.url})`;
    }).join('\n\n');
  }), {
    name: 'search_wiki',
    description: 'Search the Don\'t Starve Together wiki. Write the query in English, the wiki\'s language, '
      + 'even when the question is in another language. Returns up to 5 passages with their page and source link.',
    schema: z.object({ query: z.string().describe('Search query in English') }),
  });

  const getPage = tool(({ title }) => asToolText(async () => {
    const result = await core.pages.getPage(title);
    if (result.status === 'not_found') {
      const close = result.suggestions.length > 0 ? ` Close titles: ${result.suggestions.join(', ')}.` : '';
      return `not_found: no page titled "${title}".${close}`;
    }
    const { page } = result;
    const content = page.content.slice(0, PAGE_LIMIT);
    collect(collector, { title: page.title, section: '', excerpt: content, url: page.url });
    return `[${page.title}] (${page.url})\n${content}`;
  }), {
    name: 'get_page',
    description: 'Read one wiki page by its exact title, for example a title returned by search_wiki.',
    schema: z.object({ title: z.string().describe('Exact wiki page title') }),
  });

  const emitCard = tool(() => 'ok', {
    name: 'emit_card',
    description: 'Give the final answer as one structured card. Call this exactly once instead of replying in plain text.',
    schema: EMIT_CARD_PARAMS,
  });

  return { searchWiki, getPage, emitCard };
}
