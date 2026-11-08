import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { WikiCoreError } from '@gaming-companion/core';

const INTERNAL_ERROR = 'Internal error while reading the wiki. See server logs.';

/** A successful result: `structuredContent`, plus the same object as JSON text (research R4). */
export function okResult<T extends Record<string, unknown>>(value: T): CallToolResult & { structuredContent: T } {
  return { structuredContent: value, content: [{ type: 'text', text: JSON.stringify(value) }] };
}

/** Core errors pass their message through unchanged; anything else is logged to stderr. */
export function errorResult(err: unknown): CallToolResult {
  let text = INTERNAL_ERROR;
  if (err instanceof WikiCoreError) {
    text = err.message;
  }
  else {
    console.error(err instanceof Error ? err.stack : err);
  }
  return { isError: true, content: [{ type: 'text', text }] };
}
