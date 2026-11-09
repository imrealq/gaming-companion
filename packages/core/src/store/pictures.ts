// Spec 006 data-model.md: page_pictures and picture_files.
import type { PictureField } from '../games.js';
import type { FileInfo } from '../source/picture-source.js';
import type { Db } from './db.js';

export interface PagePictureRow {
  pageId: number;
  revisionId: number;
  field: PictureField;
  fileName: string;
}

export interface PictureRow {
  title: string;
  fileName: string;
  mime: string;
  data: Uint8Array;
  width: number;
  height: number;
  descriptionUrl: string;
}

/** Replaces every page_pictures row. Run inside the caller's transaction. */
export function replacePagePictures(db: Db, rows: PagePictureRow[]): void {
  db.prepare('DELETE FROM page_pictures').run();
  const insert = db.prepare('INSERT INTO page_pictures (page_id, revision_id, field, file_name) VALUES (?, ?, ?, ?)');
  for (const r of rows) insert.run(r.pageId, r.revisionId, r.field, r.fileName);
}

export function deleteUnreferencedFiles(db: Db): number {
  return db.prepare('DELETE FROM picture_files WHERE file_name NOT IN (SELECT file_name FROM page_pictures)').run().changes;
}

export function referencedFileNames(db: Db): string[] {
  return db.prepare('SELECT DISTINCT file_name FROM page_pictures ORDER BY file_name').pluck().all() as string[];
}

/** Inserts or updates metadata and keeps any downloaded bytes. */
export function upsertFileInfo(db: Db, info: FileInfo): void {
  db.prepare(`
    INSERT INTO picture_files (file_name, url, thumb_url, description_url, width, height, thumb_width, thumb_height,
      mime, sha1, uploaded_at)
    VALUES (@fileName, @url, @thumbUrl, @descriptionUrl, @width, @height, @thumbWidth, @thumbHeight, @mime, @sha1, @uploadedAt)
    ON CONFLICT(file_name) DO UPDATE SET url = excluded.url, thumb_url = excluded.thumb_url,
      description_url = excluded.description_url, width = excluded.width, height = excluded.height,
      thumb_width = excluded.thumb_width, thumb_height = excluded.thumb_height, mime = excluded.mime,
      sha1 = excluded.sha1, uploaded_at = excluded.uploaded_at
  `).run(info);
}

export function deleteFileInfo(db: Db, fileName: string): void {
  db.prepare('DELETE FROM picture_files WHERE file_name = ?').run(fileName);
}

/** Files with no bytes, or bytes downloaded for another sha1. */
export function filesToDownload(db: Db): { fileName: string; thumbUrl: string; sha1: string }[] {
  return db.prepare(`
    SELECT file_name AS fileName, thumb_url AS thumbUrl, sha1 FROM picture_files
    WHERE data IS NULL OR fetched_sha1 IS NOT sha1 ORDER BY file_name
  `).all() as { fileName: string; thumbUrl: string; sha1: string }[];
}

export function storeThumbnail(db: Db, fileName: string, data: Uint8Array, mime: string, sha1: string): void {
  db.prepare('UPDATE picture_files SET data = ?, data_mime = ?, fetched_sha1 = ? WHERE file_name = ?')
    .run(data, mime, sha1, fileName);
}

/** `failed` counts files still waiting for current bytes. */
export function pictureCounts(db: Db): { stored: number; failed: number } {
  return db.prepare(`
    SELECT COALESCE(SUM(data IS NOT NULL AND fetched_sha1 IS sha1), 0) AS stored,
      COALESCE(SUM(data IS NULL OR fetched_sha1 IS NOT sha1), 0) AS failed
    FROM picture_files
  `).get() as { stored: number; failed: number };
}

/** The stored picture of a page, or undefined. */
export function getPictureRow(db: Db, pageId: number): PictureRow | undefined {
  const row = db.prepare(`
    SELECT g.title, f.file_name AS fileName, f.data_mime AS mime, f.data, f.thumb_width AS width,
      f.thumb_height AS height, f.description_url AS descriptionUrl
    FROM page_pictures p JOIN pages g ON g.page_id = p.page_id JOIN picture_files f ON f.file_name = p.file_name
    WHERE p.page_id = ? AND f.data IS NOT NULL
  `).get(pageId) as (Omit<PictureRow, 'data'> & { data: Buffer }) | undefined;
  return row && { ...row, data: new Uint8Array(row.data) };
}
