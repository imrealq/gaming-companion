import fs from 'node:fs';
import type { Embedder } from './embed/embedder.js';
import { OllamaEmbedder } from './embed/ollama.js';
import { noData } from './errors.js';
import { dbPath, resolveDataDir, type Game } from './paths.js';
import { FixtureRetriever } from './retrieval/fixture.js';
import { MaintainerRetriever } from './retrieval/maintainer/index.js';
import { SqlitePageReader, type PageReader } from './retrieval/page-reader.js';
import { SqlitePictureReader, type PictureReader } from './retrieval/picture-reader.js';
import type { WikiRetriever } from './retrieval/wiki-retriever.js';
import { openReadable, type Db, type EmbeddingSpec } from './store/db.js';

export interface WikiCoreOptions {
  game?: Game; // default "dst"
  dataDir?: string; // default: see data-model.md; env GC_DATA_DIR
  retriever?: RetrieverName; // default from env GC_RETRIEVER, else "fixture"
  embedder?: Embedder; // default: Ollama (research R5); tests pass a fake
}

export interface WikiCore {
  retriever: WikiRetriever;
  pages: PageReader;
  /** Spec 006: stored infobox pictures by exact title or alias. */
  pictures: PictureReader;
  close(): void;
}

const RETRIEVERS = ['fixture', 'maintainer'] as const;

export type RetrieverName = (typeof RETRIEVERS)[number];

/** The option, else env GC_RETRIEVER, else "fixture". */
export function resolveRetrieverName(option?: string): RetrieverName {
  const value = option ?? process.env.GC_RETRIEVER;
  if (!value) return 'fixture';
  if (!(RETRIEVERS as readonly string[]).includes(value)) {
    throw new Error(`The retriever must be one of ${RETRIEVERS.join(', ')}, got "${value}".`);
  }
  return value as RetrieverName;
}

/** Opens `wiki.db` on first use, and reopens it when sync has replaced the file (research R6). */
class DbHandle {
  private db: Db | undefined;
  private identity = '';

  constructor(private readonly path: string, private readonly spec: EmbeddingSpec) {}

  get(): Db {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(this.path);
    }
    catch {
      this.close();
      throw noData();
    }
    const identity = `${stat.ino}:${stat.mtimeMs}:${stat.size}`;
    if (!this.db || identity !== this.identity) {
      this.close();
      this.db = openReadable(this.path, this.spec);
      this.identity = identity;
    }
    return this.db;
  }

  close(): void {
    this.db?.close();
    this.db = undefined;
    this.identity = '';
  }
}

export function createWikiCore(options: WikiCoreOptions = {}): WikiCore {
  const game = options.game ?? 'dst';
  const dataDir = options.dataDir ?? resolveDataDir();
  const name = resolveRetrieverName(options.retriever);
  const embedder = options.embedder ?? new OllamaEmbedder();

  const handle = new DbHandle(dbPath(dataDir, game), {
    embeddingModel: embedder.model,
    embeddingDim: embedder.dimension,
  });
  const db = () => handle.get();

  return {
    retriever: name === 'maintainer' ? new MaintainerRetriever({ db, embedder }) : new FixtureRetriever({ db }),
    pages: new SqlitePageReader({ db }),
    pictures: new SqlitePictureReader({ db }),
    close: () => handle.close(),
  };
}
