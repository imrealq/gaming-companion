// Spec 006 contracts/core-pictures.md. Exact title/alias lookup, not search or ranking.
import { MAX_TITLE_LENGTH } from '../limits.js';
import { hasPictures, type Db } from '../store/db.js';
import { findTitle } from '../store/pages.js';
import { getPictureRow } from '../store/pictures.js';

export interface WikiPicture {
  name: string; // the name that was looked up, as given
  pageTitle: string; // page it resolved to
  fileName: string; // e.g. "Spear.png"
  mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; // of the stored bytes
  data: Uint8Array; // thumbnail, at most 128 px wide
  width: number; // of the thumbnail, from metadata
  height: number;
  descriptionUrl: string; // wiki File: page
}

export interface PictureReader {
  /** One entry per name that resolves to a page with a stored picture; others are left out.
   *  Throws WikiCoreError("no_data" | "incompatible_data") like PageReader. Empty on a v1 file. */
  getPictures(names: string[]): Promise<Map<string, WikiPicture>>;
}

export class SqlitePictureReader implements PictureReader {
  private readonly db: () => Db;

  constructor(deps: { db: () => Db }) {
    this.db = deps.db;
  }

  getPictures(names: string[]): Promise<Map<string, WikiPicture>> {
    return new Promise(resolve => resolve(this.read(names)));
  }

  private read(names: string[]): Map<string, WikiPicture> {
    const db = this.db();
    const pictures = new Map<string, WikiPicture>();
    if (!hasPictures(db)) return pictures;
    for (const name of names) {
      const title = name.replace(/_/g, ' ').trim();
      if (title.length === 0 || title.length > MAX_TITLE_LENGTH || pictures.has(name)) continue;
      const match = findTitle(db, title);
      const row = match && getPictureRow(db, match.pageId);
      if (!row) continue;
      pictures.set(name, {
        name,
        pageTitle: row.title,
        fileName: row.fileName,
        mime: row.mime as WikiPicture['mime'],
        data: row.data,
        width: row.width,
        height: row.height,
        descriptionUrl: row.descriptionUrl,
      });
    }
    return pictures;
  }
}
