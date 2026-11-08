import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createWikiCore } from '@gaming-companion/core';
import { createServer } from './server.js';

// stdout carries protocol messages only; nothing else may write to it (research R1).
// The core reads GC_DATA_DIR and GC_RETRIEVER itself (research R7).
const core = createWikiCore();

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    core.close();
    process.exit(0);
  });
}

await createServer(core).connect(new StdioServerTransport());
