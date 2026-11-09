# Research: Wiki Pictures on Answer Cards

Checked against `https://dontstarve.wiki.gg/api.php` on 2026-11-09 and against the local `wiki.db`
(2,123 pages).

## R1. Picture source: the first infobox

- **Decision**: Take the picture from the first infobox in the stored wikitext.
- **Rationale**: `prop=pageimages` is rejected (`Unrecognized value for parameter "prop": pageimages`),
  so the wiki has no page-image extension. `prop=images` lists every file on the page, including
  navigation icons (the Spider page starts with Abigail fighting spiders, Armor Icon, Axe, Bat Bat).
  The infobox field is set by editors for the page subject, and the wikitext is already stored, so
  extraction needs no request. On the local data, 1,308 of 2,123 pages have an infobox picture,
  using 1,035 distinct files.
- **Alternatives considered**: `File:<Title>.png` by naming convention (the wiki's `{{Pic}}` template
  does this): not exact, breaks for titles whose file has another name (`Spider Build.png`).
  PageImages: not installed. Search by file name: not exact.

## R2. Infobox parsing rules

- **Decision**: `parseInfoboxPicture(wikitext, fields)` in `source/wikitext.ts`:
  1. The infobox is the first template whose name ends with `Infobox` (case-insensitive), e.g.
     `Object Infobox`, `Character Infobox`. Later infoboxes (Beefalo → Baby Beefalo) are ignored.
  2. Parameters split on `|` at depth 0, where `{{ }}`, `[[ ]]` and `<gallery>…</gallery>` raise the
     depth. Names are trimmed and compared case-insensitively.
  3. Fields are tried in order (`icon`, `image dst`, `image` for DST); the first non-empty, valid one wins.
  4. A value is valid as `X.png`, `File:X.png`, `Image:X.png` or `[[File:X.png|…]]`. A `<gallery>`
     value uses its first line (`Cut Grass.png|Normal` → `Cut Grass.png`).
  5. The file name is normalized: drop the `File:`/`Image:` prefix, `_` → space, collapse spaces,
     first letter upper case (MediaWiki title rules). Extensions other than png, jpg, jpeg, webp, gif
     are rejected.
- **Rationale**: Covers every shape seen: `|image = File:Spider Build.png`, `|icon = Spear.png`,
  `|image dst=Wilson Original Portrait.png`, `|icon = <gallery>` (Cut Grass), `|image =` followed by a
  gallery on the next lines (Grass). `image ds` is not in the list, so a single-player picture is
  never chosen.
- **Alternatives considered**: Rendering the page and reading the first `<img>`: needs a request per
  page and returns the same file.

## R3. File metadata

- **Decision**: `action=query&prop=imageinfo&iiprop=url|size|mime|sha1|timestamp&iiurlwidth=128`
  with up to 50 `File:` titles per request, through the same limiter (4 in flight, retries) and
  user agent as page requests. The response's `normalized` list maps the sent names back. A page with
  `missing: true` or without `imageinfo` means no picture.
- **Rationale**: One request returns url, thumburl, descriptionurl, width, height, mime, sha1 and
  upload time for 50 files, so about 21 requests cover all 1,035 files on every sync.
- **Observed**: DST inventory icons are 64×64; when the original is smaller than 128 px, `thumburl` is
  the original URL. Large pictures (Wilson portrait 425×597) get a 128 px thumbnail.

## R4. Download and validation

- **Decision**: Download `thumburl`, at most 4 in flight. Accept the bytes only when the magic bytes
  are PNG, JPEG, WebP or GIF and the size is at most 512 KB; store the detected media type.
- **Rationale**: The `mime` field describes the original; an SVG original gets a PNG thumbnail. Magic
  bytes are the only check that matters for the renderer.
- **Sizes measured**: 2 KB (Spear) to 36 KB (Wilson portrait); about 15–20 MB in total, less because
  most pictures are 64 px icons.

## R5. Storage: BLOB in `wiki.db`, schema v2

- **Decision**: Two tables (see [data-model.md](./data-model.md)); `SCHEMA_VERSION` becomes 2. Sync
  migrates a v1 staging copy with `CREATE TABLE` statements and sets the version. Readers accept v1
  and v2; on v1 the picture reader returns nothing.
- **Rationale**: Constitution II (one SQLite file per game), atomic replace through the existing
  staging rename, and the app keeps working with a v1 file until the user syncs.
- **Alternatives considered**: A `pictures/` folder next to `wiki.db`: a second store to keep in step
  with staging and rename. Bumping without read compatibility: every existing install would show
  `incompatible_data` until sync.
- **Scale**: one picture per page at most, 128 px, ≤ 512 KB. DST today: 1,035 files, about 15 MB;
  `VACUUM INTO` of the 155 MB `wiki.db` takes 0.3 s (warm cache). 20,000 files (~300 MB) would add a
  few seconds per sync.
- **Measured on the real wiki (2026-11-09, T045)**, on a copy of the local v1 `wiki.db`: the first
  sync migrated it and stored 1,416 of 1,417 files for 1,464 pages (icon 875, image 551, image dst
  38; PNG 1,385, JPEG 31); 16 MB of bytes, largest 75 KB; `wiki.db` grew from 155 MB to 177 MB. The
  one failure (`Winona Character Update Promo.gif`) downloaded on the next run. A sync with no wiki
  changes took 35 s in total; the picture step alone took 16 s (about 29 metadata requests, no
  downloads), within SC-005. Spear, Twigs, Rope, Flint, Cut Grass, Grass Tuft, Sapling, Science
  Machine, Spider, Monster Meat, Silk, Spider Gland, Wilson and Beefalo all resolve through their
  `/DST` aliases to the infobox picture; Winter and "dig up with a shovel" get none.
- **Compatibility**: a v2 `wiki.db` is not readable by companion 0.1.x (it accepts only v1), so do not
  downgrade the app after syncing with this version.
- **Later (not in this feature)**: when a game passes about 20,000 pictures, the file passes 1 GB, or
  larger pictures are needed, move picture bytes out of `wiki.db` into asset files. Asset files can
  then be stored or served from object storage or a CDN (S3, CloudFront, R2, …) and shipped
  pre-built instead of downloaded from the wiki by every install. Keep this possible now: the reader
  returns pictures through `PictureReader`, and `picture_files` keeps `file_name` and `sha1`, which can
  serve as the asset key. Moving out needs a Constitution II amendment (one SQLite file per game).
  For now the bytes stay in `wiki.db`.

## R6. Change detection

- **Decision**: On every DST sync, after the page step:
  1. Re-extract the picture of every stored page from its wikitext (local, under a second for 2,123
     pages) and replace `page_pictures` in one transaction. This also covers the first fill (FR-005).
  2. Delete `picture_files` rows no page references (FR-007).
  3. Re-query metadata for every referenced file (FR-006). Missing files lose their row.
  4. Download files with no bytes or whose `sha1` differs from the bytes' `fetched_sha1`. A failed
     download keeps the old bytes and is counted; the next sync retries because the hashes still
     differ (FR-008).
- **Rationale**: Re-uploads do not change the page revision, so only a metadata check finds them.
  Re-extracting everything is simpler than tracking per-page picture revisions and costs nothing.
- **Alternatives considered**: Extract only for fetched pages: misses the first fill and would need a
  separate backfill path.

## R7. Delivery to the overlay

- **Decision**: After the card is built, the ask service resolves the card names and puts the
  pictures in `AskResult.pictures` as `data:` URLs. The renderer accepts only
  `data:image/(png|jpeg|webp|gif);base64,` values. CSP becomes `img-src 'self' data:`.
- **Rationale**: About 8 pictures of a few KB per card; one IPC round trip; no network origin opened.
- **Alternatives considered**: A custom `protocol.handle` scheme: more main-process code for no gain
  at this size. Hotlinking: rejected in the spec.

## R8. Card names and matching

- **Decision**: `cardNames(card)` returns, deduplicated: craft `item`, `station`, each direct
  ingredient name, each raw material name and source; mob `name` and each drop; generic `title`.
  Each name is trimmed and `_` → space, then resolved with the existing `findTitle` (exact,
  `COLLATE NOCASE`, then aliases). No match → no picture.
- **Rationale**: FR-011/FR-012. `findTitle` already implements exact title/alias matching for
  `get_page`, so cards and page reads agree.
- **Alternatives considered**: FTS prefix suggestions: fuzzy, rejected by FR-012.

## R9. Prose marks (prompt v2) and the answer evaluation

- **Decision**: The model marks names in steps, tactics and generic points as `[[Name]]` (spec
  FR-016); the app strips the marks and looks the names up exactly. The eval judge sees the card with
  marks stripped, so v1 and v2 are judged on the same text.
- **Judge fix**: openevals' structured output failed with `gpt-oss:120b` on Ollama Cloud: the JSON
  schema in `format` is ignored (Markdown reply, JSON parse error) and the scoring tool is not called
  (`undefined` response). `eval/judge.ts` now asks for a JSON reply in plain text with the same
  openevals groundedness prompt and parses it leniently, with one retry. No reply failed to parse in
  the runs below.
- **Runs (2026-11-09, answer `gemma4:31b`, judge `gpt-oss:120b`, 17 questions)**:
  `eval/runs/2026-11-09T15-00-13.836Z-gemma4-31b.json` (v1) and
  `eval/runs/2026-11-09T15-01-56.620Z-gemma4-31b.json` (v2).

  | Metric | v1 | v2 |
  |--------|----|----|
  | valid cards without fallback | 100% | 100% |
  | grounded (of 12 answerable) | 41.7% (5) | 33.3% (4) |
  | not found correct (of 5) | 100% | 100% |
  | type match | 100% | 100% |

  The grounded difference is one question net (Boards and Deerclops true → false, Hound false →
  true); the judge's reasons for those flips (log sources, kiting tactics not in context) do not
  involve the marks, so it is read as run-to-run noise on 12 questions. Grounded is far below 002
  SC-005 (≥ 90%) for both prompts: the judge mostly rejects raw material sources and tactics that are
  not in the passages read. That is a pre-existing answer-quality issue, tracked outside this feature.
- **Follow-up (not in this feature)**: why grounded is low, from the judge's reasons on the v1 run
  (7 of 12 failed):
  1. *Missing lookups* (4 craft cards: Spear, Log Suit, Campfire, Science Machine): raw material
     sources and extra steps are not in the passages read, because the model reads the item's page but
     not each ingredient's page (Cut Grass sources are on the Cut Grass page). Fix options: tell the
     model to `get_page` each raw material before writing its source, or write the source as unknown
     when no passage gives it.
  2. *Unsourced tactics* (2 mob cards: Beefalo, Hound): sensible tactics ("kite them") that the wiki
     does not state. Fix: tactics only from passages, fewer entries when the wiki gives fewer.
  3. *Wrong not-found* (Winter): the card says the wiki has no guide while the passages had one.
  All runs so far used the **fixture retriever** (`fixture-1`: every query word must appear, no
  ranking), which also starves the model of passages. Re-measure after 004 makes the maintainer
  retriever the default (004 T007) before writing a prompt spec for points 1–3; run each prompt at
  least twice, since one question is 8.3 points on 12.
- **Marks check**: four v2 answers (Spear, Deerclops, winter, Log Suit) had marks on 9 of 11 prose
  lines; the 2 unmarked lines named no game thing. Every game name in the prose was marked.

