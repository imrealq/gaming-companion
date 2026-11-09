// Spec 006 research R6: the DST picture step of sync. Storage plumbing, not ranking.
import type { PictureField } from '../games.js';
import type { PictureSource } from '../source/picture-source.js';
import { WikiSourceError } from '../source/wiki-source.js';
import { parseInfoboxPicture } from '../source/wikitext.js';
import type { Db } from '../store/db.js';
import {
  deleteFileInfo, deleteUnreferencedFiles, filesToDownload, referencedFileNames, replacePagePictures,
  storeThumbnail, upsertFileInfo, type PagePictureRow,
} from '../store/pictures.js';

const INFO_BATCH = 50;
const DOWNLOADS_IN_FLIGHT = 4;
const MAX_BYTES = 524_288;

/** Research R4: the media type from magic bytes, or null when it is not an allowed raster type. */
export function detectImageType(data: Uint8Array): string | null {
  const starts = (...bytes: number[]) => bytes.every((b, i) => data[i] === b);
  if (starts(0x89, 0x50, 0x4E, 0x47)) return 'image/png';
  if (starts(0xFF, 0xD8, 0xFF)) return 'image/jpeg';
  if (starts(0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (starts(0x52, 0x49, 0x46, 0x46) && String.fromCharCode(...data.subarray(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

export async function syncPictures(
  db: Db,
  fields: readonly PictureField[],
  source: PictureSource,
  progress: (message: string) => void,
): Promise<void> {
  // 1–2. Re-extract every stored page's picture from its wikitext, then drop files nobody uses.
  const pages = db.prepare('SELECT page_id AS pageId, revision_id AS revisionId, wikitext FROM pages')
    .all() as { pageId: number; revisionId: number; wikitext: string }[];
  const rows: PagePictureRow[] = pages.flatMap((p) => {
    const picture = parseInfoboxPicture(p.wikitext, fields);
    return picture ? [{ pageId: p.pageId, revisionId: p.revisionId, ...picture }] : [];
  });
  db.transaction(() => {
    replacePagePictures(db, rows);
    deleteUnreferencedFiles(db);
  })();

  // 3. Metadata for every referenced file; files missing upstream lose their row.
  const names = referencedFileNames(db);
  let infoFailed = 0;
  for (let i = 0; i < names.length; i += INFO_BATCH) {
    const batch = names.slice(i, i + INFO_BATCH);
    try {
      const infos = await source.fetchFileInfo(batch);
      const found = new Set(infos.map(f => f.fileName));
      db.transaction(() => {
        infos.forEach(info => upsertFileInfo(db, info));
        batch.filter(n => !found.has(n)).forEach(n => deleteFileInfo(db, n));
      })();
    }
    catch (error) {
      if (!(error instanceof WikiSourceError)) throw error;
      infoFailed += batch.length;
      progress(`Picture metadata batch failed: ${error.message}`);
    }
  }

  // 4. Download new or changed thumbnails, 4 at a time. A failure keeps the old bytes.
  const queue = filesToDownload(db);
  const total = queue.length;
  let failed = 0;
  const worker = async () => {
    for (let file = queue.shift(); file; file = queue.shift()) {
      try {
        const data = await source.fetchThumbnail(file.thumbUrl);
        const mime = data.length <= MAX_BYTES ? detectImageType(data) : null;
        if (mime) storeThumbnail(db, file.fileName, data, mime, file.sha1);
        else failed++;
      }
      catch (error) {
        if (!(error instanceof WikiSourceError)) throw error;
        failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: DOWNLOADS_IN_FLIGHT }, worker));
  progress(`Pictures: ${rows.length} pages, ${names.length} files, ${total - failed}/${total} downloaded`
    + (infoFailed > 0 ? `, metadata failed for ${infoFailed}` : ''));
}
