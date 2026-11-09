# Contract: Core Pictures

Additions to [001 contracts/retrieval.md](../../001-shared-wiki-core/contracts/retrieval.md). Nothing
existing changes.

## Public API

```ts
export interface WikiPicture {
  name: string;           // the name that was looked up, as given
  pageTitle: string;      // page it resolved to
  fileName: string;       // e.g. "Spear.png"
  mime: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; // of the stored bytes
  data: Uint8Array;       // thumbnail, ≤ 128 px wide
  width: number;          // of the thumbnail, from metadata
  height: number;
  descriptionUrl: string; // wiki File: page
}

export interface PictureReader {
  /** One entry per name that resolves to a page with a stored picture; others are left out.
   *  Never throws for unknown names. Throws WikiCoreError("no_data" | "incompatible_data")
   *  like PageReader. On a v1 file it returns an empty map. */
  getPictures(names: string[]): Promise<Map<string, WikiPicture>>;
}

export interface WikiCore {
  retriever: WikiRetriever;
  pages: PageReader;
  pictures: PictureReader; // NEW
  close(): void;
}
```

Runtime exports are unchanged (types only), so `public-api.test.ts` keeps its runtime list; the
`./testing` fixture DB gains pictures for Spear, Twigs and Spider.

## Wiki source

```ts
export interface FileInfo {
  fileName: string; url: string; thumbUrl: string; descriptionUrl: string;
  width: number; height: number; thumbWidth: number; thumbHeight: number; mime: string; sha1: string; uploadedAt: string;
}

export interface PictureSource {
  /** Up to 50 names per call; missing files are left out. Throws WikiSourceError. */
  fetchFileInfo(fileNames: string[]): Promise<FileInfo[]>;
  /** Throws WikiSourceError on HTTP or network failure. */
  fetchThumbnail(url: string): Promise<Uint8Array>;
}
```

`MediaWikiSource` implements both `WikiSource` and `PictureSource` with one shared limiter.
`SyncOptions` gains `pictureSource?: PictureSource`; the picture step runs only when the game has
picture fields and a picture source is given. The CLI passes the same `MediaWikiSource`.

## Sync CLI output

The summary line adds `pictures: <stored> stored, <failed> failed` for games with pictures. Exit
codes are unchanged; `completed_with_errors` already covers failures.
