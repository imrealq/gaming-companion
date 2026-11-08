import { describe, expect, it } from 'vitest';
import * as core from '../../src/index.js';
import * as testing from '../../src/testing/index.js';

describe('public API', () => {
  it('exports exactly the runtime names in contracts/retrieval.md', () => {
    expect(Object.keys(core).sort()).toEqual(
      ['MAX_K', 'MAX_QUERY_LENGTH', 'PAGE_CONTENT_LIMIT', 'WikiCoreError', 'WikiRetriever', 'createWikiCore'],
    );
    expect(core).toMatchObject({ MAX_QUERY_LENGTH: 500, MAX_K: 50, PAGE_CONTENT_LIMIT: 20_000 });
  });

  it('exports createFixtureDb and FakeEmbedder from ./testing', () => {
    expect(Object.keys(testing).sort()).toEqual(['FakeEmbedder', 'createFixtureDb']);
  });
});
