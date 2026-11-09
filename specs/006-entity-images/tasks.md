---

description: "Task list for Wiki Pictures on Answer Cards"
---

# Tasks: Wiki Pictures on Answer Cards

**Input**: Design documents from `specs/006-entity-images/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/core-pictures.md, contracts/ipc.md, quickstart.md

**Tests**: Included. quickstart.md lists the cases the automated tests must cover. No test may use the network (Constitution VII).

**Organization**: Foundational work builds the DST picture pipeline (parse → store → first fill → read). Stories then add the card surfaces (US1, US2), exactness guards (US3) and sync upkeep (US4). All paths are relative to the repository root.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: The user story the task belongs to

## Phase 1: Setup

- [X] T001 [P] Add MediaWiki fixtures to `packages/core/tests/fixtures/mediawiki/`: `imageinfo-batch.json` (a `prop=imageinfo` response with `normalized`, entries for `File:Spear.png`, `File:Twigs.png`, `File:Spider Build.png`, `File:Wilson Original Portrait.png`, `File:Cut Grass.png`, and one `missing: true` entry), and four tiny thumbnails `thumb-spear.png`, `thumb-twigs.png`, `thumb-spider.png` (valid PNG, a few pixels) and `thumb-fake.svg` (SVG text, for rejection). Document them in the folder's `README.md`
- [X] T002 [P] Add `wikitext` infobox samples to `packages/core/tests/fixtures/wikitext/infobox/` (create the folder): `spear.txt` (`|icon = Spear.png` and `|image = Spear Dropped.png`), `spider.txt` (`|image = File:Spider Build.png`), `wilson.txt` (`|image ds=Wilson.png`, `|image dst=Wilson Original Portrait.png`), `cut-grass.txt` (`|icon = <gallery>` with `Cut Grass.png|Normal` and `Cut Grass SW.png|Shipwrecked`), `grass.txt` (`|image =` then a multi-line gallery starting `File:Grass Tuft.png|DS Normal`, then a second `{{Object Infobox`), `beefalo.txt` (two infoboxes, `Beefalo.png` first), `no-infobox.txt`, `nested.txt` (an infobox whose earlier param holds `{{Pic|24|Axe}}` and `[[File:X.png|32px|link=Y]]`), copied from the wiki shapes quoted in research.md R2

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

### Tests (write first, confirm they fail)

- [X] T003 [P] In `packages/core/tests/source/wikitext.test.ts`, add `parseInfoboxPicture` cases for every T002 sample with fields `['icon', 'image dst', 'image']`: Spear → `{ field: 'icon', fileName: 'Spear.png' }`; Spider → `{ field: 'image', fileName: 'Spider Build.png' }`; Wilson → `image dst`, `Wilson Original Portrait.png`; Cut Grass → `icon`, `Cut Grass.png`; Grass → `image`, `Grass Tuft.png`; Beefalo → `Beefalo.png`; no infobox → `null`; nested → params after the `{{Pic}}`/`[[File:]]` param are still read. Also: `File:Spider_Build.png` → `Spider Build.png`; `spear.png` → `Spear.png`; `X.svg`, `X.ogg` and an empty value fall through to the next field, and `null` when none is valid
- [X] T004 [P] In `packages/core/tests/store/db.test.ts`, add: a new schema has `schema_version = 2` and the tables `page_pictures` and `picture_files`; a v1 file (create with the v1 DDL, i.e. the current `createSchema` without picture tables and `schema_version = 1`) passes `openReadable`; `migrateToV2` on that file creates both tables, sets version 2, and running it twice is a no-op; a file with `schema_version = 3` still throws `incompatible_data`
- [X] T005 [P] In `packages/core/tests/source/mediawiki.test.ts`, add `PictureSource` cases with the fake fetch serving T001: `fetchFileInfo(['Spear.png', 'Spider Build.png', 'Nope.png'])` sends one request with `prop=imageinfo`, `iiprop=url|size|mime|sha1|timestamp`, `iiurlwidth=128` and `titles=File:Spear.png|File:Spider Build.png|File:Nope.png`, returns two `FileInfo` (with `thumbWidth`/`thumbHeight`), and leaves the missing one out; more than 50 names throws; `fetchThumbnail(url)` returns the bytes and uses the same user agent; a 500 is retried like page requests and a final failure throws `WikiSourceError`
- [X] T006 [P] Create `packages/core/tests/sync/pictures.test.ts` with a `FakePictureSource` (records `fetchFileInfo` and `fetchThumbnail` calls, serves T001, can fail chosen URLs) and the `FakeWikiSource` pattern from `packages/core/tests/sync/sync.test.ts`. Cases: first sync of pages with Spear, Twigs and Spider infoboxes stores 3 `page_pictures` rows and 3 `picture_files` rows with `data` set, `data_mime = 'image/png'` and `fetched_sha1 = sha1`; an SVG thumbnail is not stored (`data` stays NULL); a file over 512 KB is not stored; a `missing` file gets no `picture_files` row; `SyncSummary.picturesStored === 3` and `picturesFailed === 0`
- [X] T007 [P] Create `packages/core/tests/contract/picture-reader.test.ts`: on `createFixtureDb()` data, `core.pictures.getPictures(['Rope', 'rope', 'Log', 'Nope'])` returns entries for `Rope`, `rope` and `Log` (keys exactly as given) with `pageTitle`, `fileName`, `mime: 'image/png'`, non-empty `data`, `width`, `height`, `descriptionUrl`, and none for `Nope`; an alias in the fixture resolves to its target page's picture; on a v1 file it returns an empty map; with no `wiki.db` it throws `no_data`. In `packages/core/tests/contract/public-api.test.ts` keep the runtime export list unchanged

### Implementation

- [X] T008 Create `packages/core/src/games.ts` exporting `PICTURE_FIELDS: Record<Game, readonly PictureField[] | null> = { dst: ['icon', 'image dst', 'image'] }` and `type PictureField = 'icon' | 'image dst' | 'image'` (data-model.md, Picture fields; `null` means the game has no pictures)
- [X] T009 In `packages/core/src/source/wikitext.ts`, add `parseInfoboxPicture(wikitext: string, fields: readonly PictureField[]): { field: PictureField; fileName: string } | null` following research.md R2 rules 1–5: first template whose name ends with `Infobox` (case-insensitive); split params on `|` at depth 0 where `{{ }}`, `[[ ]]` and `<gallery>…</gallery>` raise the depth; try fields in order; accept `X.ext`, `File:X.ext`, `Image:X.ext`, `[[File:X.ext|…]]`, or the first line of a `<gallery>`; normalize (drop prefix, `_` → space, collapse spaces, upper-case the first letter); allowed extensions `png`, `jpg`, `jpeg`, `webp`, `gif`
- [X] T010 In `packages/core/src/store/db.ts`, set `SCHEMA_VERSION = 2`; add the two tables from data-model.md (`picture_files` with `file_name TEXT PRIMARY KEY`, `data BLOB` nullable, `data_mime`, `fetched_sha1`, `thumb_width`, `thumb_height`; `page_pictures` with `page_id INTEGER PRIMARY KEY REFERENCES pages(page_id) ON DELETE CASCADE`, `field TEXT NOT NULL CHECK (field IN ('icon', 'image dst', 'image'))`, index `page_pictures_file`) to `createSchema`; add `migrateToV2(db)` that creates them if missing and sets `schema_version = 2`; make `assertCompatible` accept `1` or `2` and add `hasPictures(db): boolean` (version 2)
- [X] T011 In `packages/core/src/sync/sync.ts` `openStaging`, call `migrateToV2(db)` after `assertCompatible` when the staging file is version 1
- [X] T012 [P] Create `packages/core/src/source/picture-source.ts` with `FileInfo` and `PictureSource` exactly as in contracts/core-pictures.md
- [X] T013 In `packages/core/src/source/mediawiki.ts`, implement `PictureSource` on `MediaWikiSource`: `fetchFileInfo` (≤ 50 names, prefix `File:`, map back through `normalized`, skip `missing` or no `imageinfo`, read `url`, `thumburl`, `descriptionurl`, `width`, `height`, `thumbwidth`, `thumbheight`, `mime`, `sha1`, `timestamp`) through `request()`; `fetchThumbnail(url)` through the same `acquire`/`release` limiter and retry loop, returning `Uint8Array` (factor the retry loop so JSON and bytes share it)
- [X] T014 Create `packages/core/src/store/pictures.ts`: `replacePagePictures(db, rows: { pageId; revisionId; field; fileName }[])` (delete all, insert all, in the caller's transaction), `deleteUnreferencedFiles(db): number`, `referencedFileNames(db): string[]`, `upsertFileInfo(db, info: FileInfo)` (keeps `data`, `data_mime`, `fetched_sha1`), `deleteFileInfo(db, fileName)`, `filesToDownload(db): { fileName; thumbUrl; sha1 }[]` (`data IS NULL OR fetched_sha1 IS NOT sha1`), `storeThumbnail(db, fileName, bytes, mime, sha1)`, `pictureCounts(db): { stored; failed }` (failed = rows still in `filesToDownload`), and `getPictureRow(db, pageId)` joining both tables where `data IS NOT NULL`
- [X] T015 Create `packages/core/src/sync/pictures.ts` with `syncPictures(db, fields, source: PictureSource, progress)` per research.md R6 steps 1–4: re-extract with `parseInfoboxPicture` for every stored page and `replacePagePictures` in one transaction; `deleteUnreferencedFiles`; `fetchFileInfo` in batches of 50 for `referencedFileNames`, `upsertFileInfo` each, `deleteFileInfo` for names not returned; download `filesToDownload` 4 at a time, accept bytes only when the magic bytes are PNG (`89 50 4E 47`), JPEG (`FF D8 FF`), GIF (`47 49 46 38`) or WebP (`RIFF….WEBP`) and length ≤ 524,288, then `storeThumbnail`; a `WikiSourceError` or rejected bytes is counted and leaves the row as is; batch metadata failures are counted per file and do not stop the step
- [X] T016 In `packages/core/src/sync/sync.ts`, add `pictureSource?: PictureSource` to `SyncOptions` and `picturesStored`, `picturesFailed` to `SyncSummary`; in `runSync`, after `syncPages` and before `fillVectors`, call `syncPictures` when `PICTURE_FIELDS[game]` is not `null` and `pictureSource` is given; in `finish`, fill both counts from `pictureCounts` (0 and 0 otherwise) and make `picturesFailed > 0` set `completed_with_errors`
- [X] T017 In `packages/core/src/cli/sync.ts`, pass the same `MediaWikiSource` instance as `source` and `pictureSource`, and print `pictures: <stored> stored, <failed> failed` in the summary when the game has picture fields (contracts/core-pictures.md, Sync CLI output)
- [X] T018 Create `packages/core/src/retrieval/picture-reader.ts` with `WikiPicture`, `PictureReader` (contracts/core-pictures.md) and `SqlitePictureReader({ db })`: for each name, trim, `_` → space, skip empty or longer than `MAX_TITLE_LENGTH`, resolve with `findTitle`, read `getPictureRow`; return an empty map when `!hasPictures(db)`
- [X] T019 In `packages/core/src/core.ts`, add `pictures: PictureReader` to `WikiCore` and construct `SqlitePictureReader` on the same `DbHandle`; in `packages/core/src/index.ts`, export the types `PictureReader` and `WikiPicture`
- [X] T020 In `packages/core/src/testing/index.ts` and `packages/core/src/testing/fixtures/wiki/pages.json`, make `createFixtureDb` fill `page_pictures` and `picture_files` for the existing fixture pages Boards, Log, Rope and Science Machine with a generated 2×2 PNG (adding Spear/Twigs/Spider pages would change existing page-count and retrieval tests) so app tests can read pictures without sync. Update `packages/core/src/testing/fixtures/wiki/README.md`

**Checkpoint**: T003–T007 pass. `pnpm typecheck` is clean. Existing sync and retrieval tests pass unchanged except the added summary fields.

---

## Phase 3: User Story 1 - See Every Item in a Craft Answer (Priority: P1) 🎯 MVP

**Goal**: A DST craft card shows the subject picture by its title and a picture next to the station, each ingredient, each raw material and each source that is an exact page name.

**Independent Test**: With the fixture DB, ask a scripted Spear question and check the card has pictures for Spear and Twigs and none for names without a page (quickstart.md, Automated; Manual step 3).

### Tests for User Story 1 (write first, confirm they fail)

- [X] T021 [P] [US1] Create `apps/companion/tests/card-names.test.ts`: for a craft card, `cardNames` returns `item`, `station`, every `directIngredients[].name`, every `rawMaterials[].name` and `rawMaterials[].source`, deduplicated, in card order; `station: null` is skipped
- [X] T022 [P] [US1] In `apps/companion/tests/ask-service.test.ts` (using its existing scripted provider setup and `createFixtureDb`), add: an `ok` result for a Spear craft card has `pictures.Spear` and `pictures.Twigs` with `src` starting `data:image/png;base64,`, `width`, `height`, `pageTitle`; the fallback card gets `pictures: {}`; a `getPictures` that throws still returns the card with `pictures: {}` and logs once
- [X] T023 [P] [US1] In `apps/companion/tests/renderer/cards.test.ts`, add: a craft card with `pictures` for the item and one ingredient renders an `img` in `.card__picture` before the title and an `img.card__inline-picture` before that ingredient's text, with `alt` equal to the name and `title` equal to `pageTitle`; entries without a picture have no `img`

### Implementation for User Story 1

- [X] T024 [P] [US1] Create `apps/companion/src/answer/card-names.ts` with `cardNames(card: ActionCard): string[]` per the table in contracts/ipc.md (craft row now; mob and generic rows in US2/US3)
- [X] T025 [US1] In `apps/companion/src/shared/ipc-types.ts`, add `CardPicture` and `pictures: Record<string, CardPicture>` to the `ok` variant of `AskResult` (contracts/ipc.md)
- [X] T026 [US1] In `apps/companion/src/answer/ask-service.ts`, widen `core` to `Pick<WikiCore, 'retriever' | 'pages' | 'pictures'>`; after the card is built and before returning `ok`, call `core.pictures.getPictures(cardNames(card))` (skip for `outcome === 'fallback'`) and map each `WikiPicture` to `{ src: 'data:' + mime + ';base64,' + base64(data), width, height, pageTitle }`; on error log `pictures failed` once and use `{}`. Update `apps/companion/src/main/controller.ts` if it narrows `core`
- [X] T027 [US1] In `apps/companion/src/renderer/cards.ts`, add a `pictures: Record<string, CardPicture> = {}` parameter to `renderCard`; add `picture(name, className)` that creates an `img` only when `pictures[name]?.src` matches `^data:image/(png|jpeg|webp|gif);base64,`, sets `alt = name`, `title = pageTitle`, and removes itself on `error`; place a `card__picture` before the craft title and a `card__inline-picture` at the start of the station field and of each ingredient and raw material `li` (wrap the source in its own `span` so it can carry its own picture)
- [X] T028 [US1] In `apps/companion/src/renderer/main.ts`, pass `v.pictures` to `renderCard`, and keep it with pinned cards
- [X] T029 [P] [US1] In `apps/companion/src/renderer/styles.css`, add `.card__picture` (48×48 box) and `.card__inline-picture` (20×20, `vertical-align: middle`), both `object-fit: contain`, and `image-rendering: pixelated` for both; titles and list text keep their current layout
- [X] T030 [US1] In `apps/companion/src/renderer/index.html`, change the CSP to `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:`

**Checkpoint**: T021–T023 pass; a Spear card in the running app shows pictures (quickstart.md, Manual step 3).

---

## Phase 4: User Story 3 - No Picture Rather Than a Wrong One (Priority: P1)

**Goal**: Only exact page names get pictures; failures leave plain text.

**Independent Test**: Cards for "How do I survive winter?" and a recipe whose source is a phrase show pictures only for exact page names, with no broken image (quickstart.md, FR-012/FR-014 rows).

### Tests for User Story 3 (write first, confirm they fail)

- [X] T031 [P] [US3] In `packages/core/tests/contract/picture-reader.test.ts`, add: `Spears`, `Spea`, `dig up with a shovel`, `Spear (weapon)` return nothing; `Spear_` with trailing `_` trimmed after `_` → space resolves; a page whose infobox has no valid picture returns nothing; a file row with `data` NULL returns nothing
- [X] T032 [P] [US3] In `apps/companion/tests/card-names.test.ts`, add: a generic card returns `[title]`, and `[]` when `notFound` is true; steps, tactics and points never appear
- [X] T033 [P] [US3] In `apps/companion/tests/renderer/cards.test.ts`, add: a `pictures` entry with `src: 'https://x/y.png'` or `'data:image/svg+xml;base64,…'` renders no `img`; dispatching `error` on a rendered `img` removes it and leaves the text; a model title `<img src=x>` still renders as text (existing test stays green)

### Implementation for User Story 3

- [X] T034 [US3] In `apps/companion/src/answer/card-names.ts`, add the generic row: `title` unless `notFound`
- [X] T035 [US3] In `apps/companion/src/renderer/cards.ts`, add the title picture to generic cards; confirm `picture()` covers the rejected `src` and `error` cases from T033

**Checkpoint**: T031–T033 pass.

---

## Phase 5: User Story 2 - See the Mob and Its Drops (Priority: P2)

**Goal**: Mob cards show the mob picture and a picture per drop that is an exact page name.

**Independent Test**: A scripted Spider mob card with the fixture DB shows the Spider picture by the title (quickstart.md, Manual step 4).

### Tests for User Story 2 (write first, confirm they fail)

- [X] T036 [P] [US2] In `apps/companion/tests/card-names.test.ts`, add: a mob card returns `name` and every `drops[]` entry, deduplicated
- [X] T037 [P] [US2] In `apps/companion/tests/renderer/cards.test.ts`, add: a mob card with pictures for `Spider` and one drop renders the title picture and one inline picture in that drop's `li`

### Implementation for User Story 2

- [X] T038 [US2] In `apps/companion/src/answer/card-names.ts`, add the mob row
- [X] T039 [US2] In `apps/companion/src/renderer/cards.ts`, add the title picture to mob cards and inline pictures to each drop `li`

**Checkpoint**: T036–T037 pass.

---

## Phase 6: User Story 4 - Pictures Stay in Step with the Wiki (Priority: P2)

**Goal**: Re-syncs update changed pictures, keep shared ones, remove unused ones, retry failures, and leave games without pictures untouched.

**Independent Test**: The sync picture tests below, with the fake sources (quickstart.md, FR-000/FR-005–FR-008 rows).

### Tests for User Story 4 (write first, confirm they fail)

- [X] T040 [P] [US4] In `packages/core/tests/sync/pictures.test.ts`, add: (a) FR-005 — build a v1 `wiki.db` with three stored pages (use `runSync` with no `pictureSource`, then set `schema_version = 1` and drop the picture tables), run `runSync` with a `pictureSource` and unchanged pages; expect `fetchPages` not called, 3 pictures stored, `schema_version = 2`. (b) FR-006 — change the `sha1` of `Spear.png` in the fake metadata only; next sync downloads exactly that file. (c) FR-008 — make the Spear thumbnail fail after (b)'s sha1 change; the old bytes stay, `picturesFailed === 1`, status `completed_with_errors`; the next sync with the failure removed downloads it and `picturesFailed === 0`. (d) FR-007 — two pages naming `Twigs.png`; remove one page upstream: the file stays; remove the other: the `picture_files` row is gone. (e) a page whose infobox now names another file switches to it and the old file is deleted when unused. (f) no metadata or download calls happen on a second sync of unchanged data except one `fetchFileInfo` batch per 50 files
- [X] T041 [P] [US4] In `packages/core/tests/sync/sync.test.ts`, add FR-000: with `PICTURE_FIELDS` for the game set to `null` (inject through a test-only override or a game without fields) or with no `pictureSource`, sync sends no picture calls, stores no picture rows, and `picturesStored`/`picturesFailed` are 0 with the same status as before

### Implementation for User Story 4

- [X] T042 [US4] Fix any gap T040/T041 expose in `packages/core/src/sync/pictures.ts` and `packages/core/src/store/pictures.ts` (the R6 steps are already in T015; this task covers ordering of delete vs metadata, `deleteFileInfo` for missing upstream files, and retry state). Done: T040/T041 passed against the T015 implementation with no changes

**Checkpoint**: T040–T041 pass; `pnpm test` is green.

---

## Phase 7: Polish & Cross-Cutting Concerns

- [X] T043 [P] Update `specs/001-shared-wiki-core/contracts/retrieval.md` with a short "Pictures (006)" section linking to `specs/006-entity-images/contracts/core-pictures.md`, and `specs/001-shared-wiki-core/data-model.md` with a pointer to schema v2
- [X] T044 [P] In `apps/companion/README.md`, add one sentence: DST cards show wiki pictures stored by sync, offline; run sync once after upgrading to fill them
- [X] T045 Run `pnpm typecheck && pnpm lint && pnpm test`, then the manual steps in `specs/006-entity-images/quickstart.md` (sync twice, offline Spear and Spider questions, the 30-question check for SC-001/SC-002), and record the sync timings and picture counts in research.md R5

---

## Phase 8: Prose names marked by the model (FR-016–FR-019)

**Goal**: Names in steps, tactics and generic points get pictures at the end of the line, from `[[Name]]` marks the model writes.

**Independent Test**: A scripted craft card whose steps read `Hái 3 [[Cut Grass]] từ [[Grass Tuft]]` renders `Hái 3 Cut Grass từ Grass Tuft` with the two pictures at the end of the line.

- [X] T046 [P] In `apps/companion/tests/card-names.test.ts`, add: `proseNames('Hái 3 [[Cut Grass]] từ [[Grass Tuft]] và [[Cut Grass]]')` returns `['Cut Grass', 'Grass Tuft']`; `stripMarks` returns `Hái 3 Cut Grass từ Grass Tuft và Cut Grass`; `[[ ]]`, `[[a|b]]`, unclosed `[[x` and names over 80 characters are not marks (shown as written, minus nothing); `cardNames` adds marked names from steps, tactics and generic points (not from a not-found card)
- [X] T047 [P] In `apps/companion/tests/renderer/cards.test.ts`, add: a step `Hái 3 [[Cut Grass]] từ [[Grass Tuft]]` renders that text without brackets and two `img.card__trail-picture` at the end of the `li`; a line with 4 resolved marks shows 3; an unresolved mark shows no picture and no brackets; mob tactics and generic points behave the same
- [X] T048 Create the marks helpers in `apps/companion/src/answer/card-names.ts`: `MARK = /\[\[([^[\]|]{1,80})\]\]/g`, `proseNames(text)`, `stripMarks(text)`; extend `cardNames` with the prose names
- [X] T049 In `apps/companion/src/renderer/cards.ts`, render steps, tactics and points with `stripMarks` and up to 3 trailing pictures from `proseNames` (FR-017, FR-018)
- [X] T050 Add `apps/companion/prompts/system.v2.txt` (`# version: v2`): v1 plus the FR-016 rule with one example; point `apps/companion/src/main/index.ts` and `apps/companion/eval/cli.ts` at v2; keep v1 for the baseline run
- [X] T051 Check that eval and follow-ups read card text without marks where it matters: strip marks in `apps/companion/eval/harness.ts` before judging if the judge sees prose, and in `apps/companion/src/answer/follow-ups.ts` if it copies prose. Done: the judge now gets the card without marks; follow-ups read only name fields, so no change; `eval run` takes `--prompt` so v1 can be run from this branch
- [ ] T052 Run the answer evaluation with v1 and v2 (`eval run`, then `eval compare`), commit both runs in `apps/companion/eval/runs/`, and record the result in research.md (FR-019; needs `OLLAMA_API_KEY`, maintainer)

## Dependencies & Execution Order

- Setup (T001–T002) → Foundational tests (T003–T007) → Foundational implementation: T008 → T009; T010 → T011; T012 → T013; T014 → T015 → T016 → T017; T018 → T019 → T020.
- US1 (T021–T030) needs T019–T020. US3 and US2 need US1's `card-names.ts` and `picture()` (T024, T027). US4 needs T016 only and can run in parallel with US1–US3 (core vs app files).
- Polish after all stories.

### Parallel Examples

```text
Foundational tests: T003 wikitext | T004 db | T005 mediawiki | T006 sync/pictures | T007 picture-reader
After T019–T020:   US1 (apps/companion)  ||  US4 (packages/core)
US1 tests:         T021 card-names | T022 ask-service | T023 cards
```

## Implementation Strategy

MVP is Foundational + US1: after `pnpm sync`, a Spear card shows its pictures offline. Then US3 (exactness guards, P1), US2 (mob cards) and US4 (upkeep). Commit per phase, for example
`feat(core): store DST infobox pictures in wiki.db during sync` and
`feat(companion): show wiki pictures on DST answer cards`.
