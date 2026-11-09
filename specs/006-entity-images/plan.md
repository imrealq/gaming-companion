# Implementation Plan: Wiki Pictures on Answer Cards

**Branch**: `docs/entity-images` | **Date**: 2026-11-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/006-entity-images/spec.md`

## Summary

DST sync gets a picture step after the page step. It reads the first infobox of every stored page
(fields `icon`, `image dst`, `image`), asks the wiki for file metadata in batches of 50, downloads a
128 px thumbnail for each new or changed file, and stores it as a BLOB in `wiki.db` (schema v2). The
core gets a `pictures` reader that resolves names by exact title or alias. After an answer, the
companion collects the names on the card, looks them up, and sends the pictures with the card as
`data:` URLs; the renderer shows them next to the title and list entries. Games without picture
fields skip the step entirely. Details are in [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript ~6.0, Node 22 LTS, Electron (as in 002)

**Primary Dependencies**: No new dependencies

**Storage**: `wiki.db` schema v2: new tables `page_pictures` and `picture_files` (BLOB). v1 files stay readable and are migrated by the next sync.

**Testing**: Vitest. Core: wikitext parser, sync with the fake MediaWiki fetch and fixture files, picture reader. App: ask service and renderer with `happy-dom`.

**Target Platform**: Linux desktop, as in 002

**Project Type**: `packages/core` (parser, store, sync, reader) and `apps/companion` (ask result, cards, CSP)

**Performance Goals**: Lookup of up to 20 names per card in under 10 ms. First fill about 21 metadata requests and about 1,035 downloads; later syncs about 21 metadata requests (SC-005).

**Constraints**: No network in tests (Constitution VII). Same 4-in-flight request limit and user agent as page sync. Prompt and card schema unchanged.

**Scale/Scope**: About 1,300 pages with a picture, about 1,035 files, 15–20 MB

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Check | Status |
|-----------|-------|--------|
| I. Shared core, separate surfaces | Parsing, storage, sync and lookup are in the core. The app only maps card names to the core lookup and renders. The MCP server is untouched. | Pass |
| II. Local-first retrieval | Pictures live in the game's single `wiki.db`; cards need no network. | Pass |
| III. Maintainer-authored retrieval | Lookup is exact title/alias match through the existing `findTitle`; no search or ranking changes. | Pass |
| IV. Measured quality | Retrieval, prompt and model are unchanged, so no new evaluation run is required. SC-001/SC-002 are checked by hand on the list in quickstart.md. | Pass |
| V. Replaceable boundaries | One new narrow interface, `PictureSource`, needed as the test seam for metadata and downloads. | Pass |
| VI. Minimal LangChain runtime | No dependency changes. | Pass |
| VII. Deterministic offline tests | Metadata responses and thumbnail bytes are fixtures; the fake fetch serves them. | Pass |
| Technical constraints | DST stays the only game; pictures are on for DST only. | Pass |

**Post-design re-check (after Phase 1)**: Pass. Nothing for Complexity Tracking.

## Project Structure

### Documentation (this feature)

```text
specs/006-entity-images/
├── plan.md              # This file
├── research.md          # Phase 0: decisions R1–R8
├── data-model.md        # Phase 1: schema v2, entities, sync states
├── quickstart.md        # Phase 1: validation steps
├── contracts/
│   ├── core-pictures.md # core public API and sync summary additions
│   └── ipc.md           # changes to 002's AskResult, cards and CSP
└── tasks.md             # Phase 2 (/speckit-tasks), not created here
```

### Source Code (files touched)

```text
packages/core/src/
├── games.ts                      # NEW: PICTURE_FIELDS per game (dst: icon, image dst, image)
├── source/wikitext.ts            # parseInfoboxPicture(wikitext, fields)
├── source/picture-source.ts      # NEW: PictureSource interface, FileInfo
├── source/mediawiki.ts           # implements PictureSource (imageinfo, thumbnail download)
├── store/db.ts                   # SCHEMA_VERSION 2, migrateToV2, accept v1 on read
├── store/pictures.ts             # NEW: page_pictures / picture_files queries
├── sync/pictures.ts              # NEW: syncPictures(db, game, source, progress)
├── sync/sync.ts                  # call syncPictures; picturesFailed in SyncSummary
├── retrieval/picture-reader.ts   # NEW: SqlitePictureReader (exact title/alias)
├── core.ts                       # WikiCore.pictures
├── index.ts                      # export the picture types
└── cli/sync.ts                   # pass the MediaWiki source as picture source; print picture counts
packages/core/tests/              # parser, migration, sync pictures, reader, public API

apps/companion/src/
├── answer/card-names.ts          # NEW: names on a card (title, station, ingredients, raw, source, drops)
├── answer/ask-service.ts         # look up pictures after the card; AskResult.pictures
├── shared/ipc-types.ts           # CardPicture, AskResult.pictures
├── renderer/cards.ts             # title picture and inline pictures
├── renderer/styles.css           # fixed picture boxes
└── renderer/index.html           # CSP img-src 'self' data:
apps/companion/tests/             # card names, ask service, renderer
```

**Structure Decision**: Everything that touches wiki data stays in the core (Constitution I). The
per-game switch is a constant next to the `Game` type, since DST is the only game; it moves into a
game registry when a second game arrives.

## Complexity Tracking

None.
