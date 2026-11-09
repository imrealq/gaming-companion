# Data Model: Wiki Pictures on Answer Cards

## Schema v2 (`wiki.db`, DST)

v1 tables are unchanged. Migration from v1 creates the two tables and sets
`meta.schema_version = 2`.

```sql
CREATE TABLE picture_files (
  file_name       TEXT PRIMARY KEY,   -- normalized, without "File:" (research R2)
  url             TEXT NOT NULL,      -- original
  thumb_url       TEXT NOT NULL,      -- 128 px, or the original when smaller
  description_url TEXT NOT NULL,      -- File: page, for attribution
  width           INTEGER NOT NULL,   -- original
  height          INTEGER NOT NULL,
  thumb_width     INTEGER NOT NULL,   -- of thumb_url, from imageinfo (thumbwidth)
  thumb_height    INTEGER NOT NULL,
  mime            TEXT NOT NULL,      -- original, from the wiki
  sha1            TEXT NOT NULL,      -- current, from the wiki
  uploaded_at     TEXT NOT NULL,      -- ISO-8601
  data            BLOB,               -- thumbnail bytes; NULL until downloaded
  data_mime       TEXT,               -- detected from magic bytes
  fetched_sha1    TEXT                -- sha1 the bytes were downloaded for
);

CREATE TABLE page_pictures (
  page_id     INTEGER PRIMARY KEY REFERENCES pages(page_id) ON DELETE CASCADE,
  revision_id INTEGER NOT NULL,       -- page revision the picture was read from
  field       TEXT NOT NULL CHECK (field IN ('icon', 'image dst', 'image')),
  file_name   TEXT NOT NULL           -- no FK: the file row may be missing or not yet queried
);
CREATE INDEX page_pictures_file ON page_pictures(file_name);
```

## Entities

- **Page picture**: `page_pictures` row. At most one per page. Validation: `field` from the game's
  picture fields; `file_name` normalized with an allowed extension.
- **Picture file**: `picture_files` row, shared by every page that names it.
- **Picture fields**: `PICTURE_FIELDS: Record<Game, readonly string[] | null>`; `dst` →
  `['icon', 'image dst', 'image']`. `null` means the game has no pictures and sync skips the step.
- **Card picture** (app, not stored): `{ name, src, width, height, pageTitle }`, see
  [contracts/ipc.md](./contracts/ipc.md).

A name shows a picture when: it resolves to a page (research R8), the page has a `page_pictures`
row, the file row exists, and `data` is not NULL.

## Picture file states during sync

```text
(none) --referenced, metadata found--> queried (data NULL)
queried --download ok--> stored (fetched_sha1 = sha1)
queried --download failed--> queried (counted, retried next sync)
stored --sha1 changed upstream--> stale (old bytes still shown)
stale --download ok--> stored
stale --download failed--> stale (counted, retried)
any --no page references it / missing upstream--> (deleted)
```

## Sync summary

`SyncSummary` gains `picturesStored`, `picturesFailed` (counts after the run). `picturesFailed > 0`
makes the status `completed_with_errors`. For a game with `PICTURE_FIELDS = null` both are 0 and no
picture request is sent.
