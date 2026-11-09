// A real fixture-backed core with switches for error cases (research R5).
import { createWikiCore, WikiCoreError, type WikiCore, type WikiCoreErrorCode } from '@gaming-companion/core';
import { createFixtureDb, FakeEmbedder } from '@gaming-companion/core/testing';

const MESSAGES: Record<WikiCoreErrorCode, string> = {
  no_data: 'No wiki data found. Run `pnpm sync` first.',
  incompatible_data: 'Wiki data is incompatible (schema). Run `pnpm sync --rebuild`.',
  invalid_query: 'The search query is empty.',
};

export interface TestCore {
  core: Pick<WikiCore, 'retriever' | 'pages' | 'pictures'>;
  /** The next search, getPage or getPictures call throws a WikiCoreError with this code. */
  failNext(code: WikiCoreErrorCode): void;
  /** Every search returns degraded: true from now on. */
  degrade(): void;
  cleanup(): void;
}

export function createTestCore(): TestCore {
  const fixture = createFixtureDb();
  const real = createWikiCore({ dataDir: fixture.dataDir, retriever: 'fixture', embedder: new FakeEmbedder() });
  let failure: WikiCoreErrorCode | undefined;
  let degraded = false;

  const check = () => {
    const code = failure;
    failure = undefined;
    if (code) throw new WikiCoreError(code, MESSAGES[code]);
  };

  // The retriever is a BaseRetriever instance, so wrap its methods instead of copying it.
  const retriever = Object.create(real.retriever) as WikiCore['retriever'];
  retriever.search = async (query, options) => {
    check();
    const response = await real.retriever.search(query, options);
    return degraded ? { ...response, degraded: true } : response;
  };

  return {
    core: {
      retriever,
      pages: {
        getPage: (title) => {
          check();
          return real.pages.getPage(title);
        },
      },
      pictures: {
        getPictures: (names) => {
          check();
          return real.pictures.getPictures(names);
        },
      },
    },
    failNext: (code) => {
      failure = code;
    },
    degrade: () => {
      degraded = true;
    },
    cleanup: () => {
      real.close();
      fixture.cleanup();
    },
  };
}
