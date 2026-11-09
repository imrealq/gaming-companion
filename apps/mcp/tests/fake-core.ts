import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  WikiRetriever,
  type GetPageResult,
  type SearchResponse,
  type SearchResult,
  type WikiCore,
} from '@gaming-companion/core';
import { createServer } from '../src/server.js';

type SearchFn = (query: string, options?: { k?: number }) => Promise<SearchResponse>;
type GetPageFn = (title: string) => Promise<GetPageResult>;

class FakeRetriever extends WikiRetriever {
  lc_namespace = ['gaming_companion', 'tests'];
  readonly version = 'fake-1';

  constructor(private readonly fn: SearchFn, private readonly calls: Parameters<SearchFn>[]) {
    super();
  }

  search(query: string, options?: { k?: number }): Promise<SearchResponse> {
    this.calls.push([query, options]);
    return this.fn(query, options);
  }
}

export interface FakeCore extends WikiCore {
  searchCalls: Parameters<SearchFn>[];
  getPageCalls: string[];
}

export function createFakeCore(fns: { search?: SearchFn; getPage?: GetPageFn } = {}): FakeCore {
  const search = fns.search ?? (() => Promise.resolve({ results: [], degraded: false }));
  const getPage = fns.getPage ?? (() => Promise.resolve({ status: 'not_found', suggestions: [] }));
  const searchCalls: Parameters<SearchFn>[] = [];
  const getPageCalls: string[] = [];
  return {
    retriever: new FakeRetriever(search, searchCalls),
    pages: {
      getPage: (title) => {
        getPageCalls.push(title);
        return getPage(title);
      },
    },
    pictures: { getPictures: () => Promise.resolve(new Map()) },
    close: () => {},
    searchCalls,
    getPageCalls,
  };
}

export function sampleResult(
  overrides: { excerpt?: string } & Partial<SearchResult['metadata']> = {},
): SearchResult {
  const { excerpt = 'Boards are a Refined item.', ...metadata } = overrides;
  return {
    excerpt,
    metadata: {
      rank: 1,
      pageId: 101,
      passageId: 1001,
      title: 'Boards',
      section: 'Crafting',
      url: 'https://dontstarve.wiki.gg/wiki/Boards',
      ...metadata,
    },
  };
}

/** Connects an SDK client to `createServer(core)` over an in-memory transport. */
export async function connect(core: WikiCore): Promise<Client> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await createServer(core).connect(serverTransport);
  const client = new Client({ name: 'test-client', version: '0.0.0' });
  await client.connect(clientTransport);
  return client;
}

/** Calls a tool and returns the result typed as a plain tool result. */
export async function call(client: Client, name: string, args: Record<string, unknown>): Promise<CallToolResult> {
  return await client.callTool({ name, arguments: args }) as CallToolResult;
}

export function text(result: CallToolResult): string {
  const block = result.content[0];
  return block?.type === 'text' ? block.text : '';
}
