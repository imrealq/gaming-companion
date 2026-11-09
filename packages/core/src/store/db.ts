import fs from 'node:fs';
import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';
import { incompatibleData, noData, WikiCoreError } from '../errors.js';

export type Db = Database.Database;

export const SCHEMA_VERSION = 2;
/** Versions readers accept; v1 has no picture tables (spec 006 research R5). */
const READABLE_VERSIONS = ['1', '2'];
export const SOURCE_BASE_URL = 'https://dontstarve.wiki.gg';
export const LICENSE = 'CC BY-SA 4.0';

export interface EmbeddingSpec {
  embeddingModel: string;
  embeddingDim: number;
}

export function openDb(path: string, options: { readonly?: boolean } = {}): Db {
  const readonly = options.readonly ?? false;
  const db = new Database(path, { readonly, fileMustExist: readonly });
  sqliteVec.load(db);
  db.pragma('foreign_keys = ON');
  return db;
}

const PICTURE_TABLES = `
  CREATE TABLE IF NOT EXISTS picture_files (
    file_name TEXT PRIMARY KEY,
    url TEXT NOT NULL,
    thumb_url TEXT NOT NULL,
    description_url TEXT NOT NULL,
    width INTEGER NOT NULL,
    height INTEGER NOT NULL,
    thumb_width INTEGER NOT NULL,
    thumb_height INTEGER NOT NULL,
    mime TEXT NOT NULL,
    sha1 TEXT NOT NULL,
    uploaded_at TEXT NOT NULL,
    data BLOB,
    data_mime TEXT,
    fetched_sha1 TEXT
  );
  CREATE TABLE IF NOT EXISTS page_pictures (
    page_id INTEGER PRIMARY KEY REFERENCES pages(page_id) ON DELETE CASCADE,
    revision_id INTEGER NOT NULL,
    field TEXT NOT NULL CHECK (field IN ('icon', 'image dst', 'image')),
    file_name TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS page_pictures_file ON page_pictures(file_name);
`;

/** Creates schema v2 (data-model.md of 001 and 006). */
export function createSchema(db: Db, spec: EmbeddingSpec): void {
  const dim = Math.trunc(spec.embeddingDim);
  db.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE sync_runs (
      id INTEGER PRIMARY KEY,
      started_at TEXT NOT NULL,
      finished_at TEXT,
      status TEXT NOT NULL,
      pages_added INTEGER NOT NULL DEFAULT 0,
      pages_updated INTEGER NOT NULL DEFAULT 0,
      pages_removed INTEGER NOT NULL DEFAULT 0,
      pages_failed INTEGER NOT NULL DEFAULT 0,
      pages_skipped INTEGER NOT NULL DEFAULT 0,
      vectors_missing INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE sync_failures (
      sync_id INTEGER NOT NULL REFERENCES sync_runs(id),
      title TEXT NOT NULL,
      error TEXT NOT NULL
    );
    CREATE TABLE pages (
      page_id INTEGER PRIMARY KEY,
      title TEXT UNIQUE NOT NULL,
      url TEXT NOT NULL,
      revision_id INTEGER NOT NULL,
      revision_time TEXT NOT NULL,
      wikitext TEXT NOT NULL,
      content_text TEXT NOT NULL,
      synced_at TEXT NOT NULL,
      sync_id INTEGER NOT NULL REFERENCES sync_runs(id)
    );
    CREATE TABLE aliases (
      alias TEXT PRIMARY KEY,
      page_id INTEGER NOT NULL REFERENCES pages(page_id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('redirect', 'dst_variant'))
    );
    CREATE INDEX aliases_page_id ON aliases(page_id);
    CREATE TABLE skipped_pages (
      page_id INTEGER PRIMARY KEY,
      title TEXT NOT NULL,
      revision_id INTEGER NOT NULL,
      reason TEXT NOT NULL CHECK (reason IN ('other_game', 'shadowed'))
    );
    CREATE TABLE passages (
      passage_id INTEGER PRIMARY KEY,
      page_id INTEGER NOT NULL REFERENCES pages(page_id) ON DELETE CASCADE,
      ordinal INTEGER NOT NULL,
      section TEXT NOT NULL,
      text TEXT NOT NULL,
      has_vector INTEGER NOT NULL DEFAULT 0,
      UNIQUE (page_id, ordinal)
    );
    CREATE VIRTUAL TABLE passages_fts USING fts5(title, section, text, tokenize='porter unicode61');
    CREATE VIRTUAL TABLE passage_vectors USING vec0(passage_id INTEGER PRIMARY KEY, embedding float[${dim}]);
  `);
  db.exec(PICTURE_TABLES);
  const setMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?)');
  setMeta.run('schema_version', String(SCHEMA_VERSION));
  setMeta.run('game', 'dst');
  setMeta.run('source_base_url', SOURCE_BASE_URL);
  setMeta.run('license', LICENSE);
  setMeta.run('embedding_model', spec.embeddingModel);
  setMeta.run('embedding_dim', String(dim));
}

/** Adds the picture tables to a v1 file and sets version 2. A v2 file is left as is. */
export function migrateToV2(db: Db): void {
  db.transaction(() => {
    db.exec(PICTURE_TABLES);
    setMeta(db, 'schema_version', String(SCHEMA_VERSION));
  })();
}

/** True when the file has the picture tables (schema v2). */
export function hasPictures(db: Db): boolean {
  return getMeta(db, 'schema_version') === '2';
}

export function getMeta(db: Db, key: string): string | undefined {
  const row = db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value;
}

export function setMeta(db: Db, key: string, value: string): void {
  db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, value);
}

/** Throws `incompatible_data` when schema version, embedding model or dimension differ. */
export function assertCompatible(db: Db, expected: EmbeddingSpec): void {
  let meta: Map<string, string>;
  try {
    const rows = db.prepare('SELECT key, value FROM meta').all() as { key: string; value: string }[];
    meta = new Map(rows.map(r => [r.key, r.value]));
  }
  catch {
    throw incompatibleData('the database cannot be read');
  }
  if (!READABLE_VERSIONS.includes(meta.get('schema_version') ?? '')) {
    throw incompatibleData(`schema version ${meta.get('schema_version') ?? 'missing'}, expected ${SCHEMA_VERSION}`);
  }
  if (meta.get('embedding_model') !== expected.embeddingModel) {
    throw incompatibleData(`embedding model ${meta.get('embedding_model')}, expected ${expected.embeddingModel}`);
  }
  if (meta.get('embedding_dim') !== String(expected.embeddingDim)) {
    throw incompatibleData(`embedding dimension ${meta.get('embedding_dim')}, expected ${expected.embeddingDim}`);
  }
}

/** Throws `no_data` or `incompatible_data` unless `db` holds a completed, compatible sync. */
export function assertReadable(db: Db, expected: EmbeddingSpec): void {
  assertCompatible(db, expected);
  if (getMeta(db, 'last_completed_sync_id') === undefined) throw noData();
}

/** Opens `path` read-only and checks it; a missing file is `no_data`, a damaged one `incompatible_data`. */
export function openReadable(path: string, expected: EmbeddingSpec): Db {
  if (!fs.existsSync(path)) throw noData();
  let db: Db;
  try {
    db = openDb(path, { readonly: true });
  }
  catch {
    throw incompatibleData('the database cannot be opened');
  }
  try {
    assertReadable(db, expected);
  }
  catch (error) {
    db.close();
    throw error instanceof WikiCoreError ? error : incompatibleData('the database cannot be read');
  }
  return db;
}
