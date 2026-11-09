# Feature Specification: Wiki Pictures on Answer Cards

**Feature Branch**: `docs/entity-images`

**Created**: 2026-11-09

**Status**: Draft

**Input**: User description: "Viết spec khi trả lời kèm ảnh chính xác nhân vật hoặc vật dụng trong bài viết. Cách lấy ảnh đúng như thế nào? Meta ảnh?" Follow-up: "Trong mỗi câu trả lời hoặc câu hỏi tôi cần ảnh (chủ yếu danh từ). Ví dụ: chế tạo spear — tôi cần biết spear trông như thế nào, grass là gì, nguồn lấy như nào. Đây là trường hợp đặc biệt, có thể game khác sẽ không cần. Xử lý chung: lấy wiki. Xử lý riêng: game DST cần ảnh các vật phẩm." Storage option A chosen: pictures are downloaded during sync and work offline. Follow-up on prose lines: "Trong mỗi dòng giải thích có các danh từ thì sao?" → the model marks names (option B). Follow-up: "Xử lý chung mọi game không lấy ảnh, chỉ cần thông tin wiki."

**Depends on**: [001-shared-wiki-core](../001-shared-wiki-core/spec.md) (sync keeps page wikitext and aliases) and [002-companion-overlay](../002-companion-overlay/spec.md) (answer cards), both merged.

## Overview

The feature has two layers:

- **Shared (every game)**: unchanged. Sync fetches and stores wiki text only; no picture requests, no picture storage.
- **DST only**: sync also takes one picture per wiki page from the page infobox, with its metadata, and keeps it in the DST wiki data so it works offline. Answer cards show a picture next to every thing they name: the subject, the crafting station, each ingredient, each raw material and its source, each mob drop. Other games get none of this unless their own spec adds it.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - See Every Item in a Craft Answer (Priority: P1)

The player asks "chế tạo spear". The card shows the Spear picture by its title, and a small picture next to each name it lists: the station, Twigs, Rope, Flint, the raw materials (Cut Grass, Twigs, Flint) and where they come from (Grass Tuft, Sapling). The player learns what Spear looks like, what "grass" is and what to look for on the map without leaving the game.

**Why this priority**: It is the case the player asked for, and craft answers name the most things.

**Independent Test**: With a synced DST wiki and no network, ask for the Spear recipe and check that every name on the card that is a wiki page has the picture from that page's infobox, and every other name has none.

**Acceptance Scenarios**:

1. **Given** a craft card for Spear, **When** the card is shown, **Then** the title shows the Spear page picture.
2. **Given** the card lists Twigs, Rope and Flint as ingredients, **When** the card is shown, **Then** each shows the picture of its own page.
3. **Given** a raw material Cut Grass with source "Grass Tuft", **When** the card is shown, **Then** Cut Grass shows the Cut Grass picture and the source shows the picture of the page Grass Tuft resolves to.
4. **Given** the network is off, **When** the card is shown, **Then** all pictures still appear.

---

### User Story 2 - See the Mob and Its Drops (Priority: P2)

The player asks how to beat a Spider. The card shows the Spider picture by its title and a picture next to each drop (Monster Meat, Silk, Spider Gland).

**Why this priority**: Same value as Story 1 for the second structured card type.

**Independent Test**: Ask about Spider offline and check the title and drop pictures against their wiki pages.

**Acceptance Scenarios**:

1. **Given** a mob card for Spider, **When** the card is shown, **Then** the title shows the Spider page picture and each drop that is a wiki page shows its picture.
2. **Given** a character question about Wilson, **When** the card is shown, **Then** the title shows the DST picture, not the single-player one.

---

### User Story 3 - No Picture Rather Than a Wrong One (Priority: P1)

When the app is not sure which page a name means, that name has no picture. A wrong picture misleads more than none.

**Why this priority**: "Exact" is the requirement.

**Independent Test**: Ask a general question ("How do I survive winter?") and a recipe whose source is a phrase ("dig up with a shovel"), and check that only exact page names get pictures and the cards still look complete.

**Acceptance Scenarios**:

1. **Given** a name that does not match a page title or alias exactly, **When** the card is shown, **Then** it has no picture.
2. **Given** a matched page without an infobox picture, **When** the card is shown, **Then** it has no picture.
3. **Given** a picture that failed to download in the last sync, **When** the card is shown, **Then** that name shows without a picture and without an error or broken-image icon.

---

### User Story 4 - Pictures Stay in Step with the Wiki (Priority: P2)

The maintainer runs sync again. Pictures for changed pages are updated, pictures re-uploaded on the wiki without a page edit are updated too, and pictures no page uses any more are removed.

**Why this priority**: Without it pictures go stale or wrong after wiki edits.

**Independent Test**: With a fake wiki source, change a page's infobox picture, re-upload a file without a page edit, and remove a page; run sync and check the stored pictures after each change.

**Acceptance Scenarios**:

1. **Given** existing wiki data from before this feature, **When** sync runs, **Then** every page with an infobox picture gets it, without fetching unchanged pages again.
2. **Given** a file re-uploaded on the wiki and the page unchanged, **When** sync runs, **Then** the new picture is stored.
3. **Given** a picture used by two pages and one page removed, **When** sync runs, **Then** the picture stays for the other page; when no page uses it, it is removed.
4. **Given** some picture downloads fail, **When** sync finishes, **Then** page text is synced normally, the failures are reported, and the next sync retries them.

---

### Edge Cases

- A page holds several infoboxes (Beefalo: Beefalo, then Baby Beefalo; Grass: tuft, then another object): the first infobox is the page subject.
- The infobox names both an inventory icon and a scene picture (Spear: `icon`, `image`): the inventory icon is used, because it is what the player sees in inventory and crafting menus.
- The infobox names pictures per game (Wilson: `image ds`, `image dst`): the DST picture is used; else the generic one; never a picture marked for another game only.
- The field holds a gallery of variants instead of one file (Cut Grass `icon`: Normal, Shipwrecked; Grass `image`: DS Normal, DS Picked, …): the first entry is used.
- The value is written with or without `File:`, or with `_` for spaces: same file.
- The named file does not exist on the wiki, or is not a raster image (PNG, JPEG, WebP, GIF): no picture.
- The same name appears twice on one card (Twigs as ingredient and raw material): both show the same picture.
- Prose (steps, tactics, generic points) is never scanned by the app. Only names the model marks as `[[Name]]` get pictures there; unmarked words get none.
- A marked name that is not a page title or alias exactly (`[[dig up with a shovel]]`) shows as plain text with no picture.
- The model forgets to mark names: the line shows as plain text. Brackets are never shown to the player.

## Requirements *(mandatory)*

### Functional Requirements

**Shared (every game)**

- **FR-000**: Sync for a game without pictures MUST behave as before: no picture requests, no picture data, same sync report.

**DST picture sync**

- **FR-001**: DST sync MUST take at most one picture per page from the first infobox of its stored wikitext, using the fields `icon`, `image dst`, `image` in that order.
- **FR-002**: Lists of every file used on a page MUST NOT be used as a picture source, because they include icons of other things.
- **FR-003**: For each picture, sync MUST keep: file name, source field, original URL, thumbnail URL, width, height, media type, content hash, upload time, and the page revision it was taken from.
- **FR-004**: Sync MUST download a 128 px wide thumbnail of each picture and keep it with the DST wiki data, so pictures show with no network.
- **FR-005**: The first sync after this feature MUST fill pictures for all stored pages from their stored wikitext, without fetching unchanged pages again.
- **FR-006**: Every sync MUST re-check the metadata of all stored pictures and download again only those whose content hash changed.
- **FR-007**: A picture MUST be removed when no stored page uses it any more.
- **FR-008**: A failed picture download MUST NOT fail page sync. Sync MUST report the number of failed pictures and retry them on the next run.
- **FR-009**: DST wiki data MUST offer a lookup that returns the picture of the page whose title or alias exactly matches a name, or nothing.

**DST answer cards**

- **FR-010**: Cards for any other game MUST show no pictures.
- **FR-011**: A DST card MUST show a picture for each of these names that resolves through FR-009: the title (craft item, mob name, generic title), the station, each direct ingredient, each raw material, each raw material source, each mob drop.
- **FR-012**: Matching MUST be exact on title or alias, ignoring case and `_` versus space only. No fuzzy, partial or search-based matching.
- **FR-013**: The title picture MUST be shown at 224 px on the right of the title. Each list entry MUST have a fixed 160 px picture slot before its text, empty when the entry has no picture, so text lines up. Pictures of other names on a line (source, station) MUST be shown at 160 px at the end of the line. No picture MUST be placed inside text. Each picture's alternative text MUST be the name it stands for.
- **FR-014**: A missing or unreadable picture MUST leave its name as plain text.
- **FR-015**: The model MUST NOT choose or write pictures or picture URLs; the app derives them from names on the card.

**DST prose lines**

- **FR-016**: The answer prompt MUST ask the model to wrap every wiki item, mob, structure, character and place name in steps, tactics and generic points in double square brackets, as the page title without `/DST` (`Hái 3 [[Cut Grass]] từ [[Grass Tuft]]`), and nowhere else.
- **FR-017**: The overlay MUST show prose lines without the brackets.
- **FR-018**: Each marked name that resolves through FR-009 MUST get a 160 px picture at the end of its line, in order of appearance, each name once per line. A line with more than 3 such pictures MUST show all of them at 120 px in a wrapping gallery below its text.
- **FR-019**: The prompt change MUST come with before and after answer evaluation results (Constitution IV).

### Key Entities

- **Page picture** (DST): one per page at most. Page id, page revision, file name, source field (icon, image dst, image), original URL, thumbnail URL, width, height, media type, content hash, upload time.
- **Picture file** (DST): the stored 128 px thumbnail, keyed by file name and content hash, shared by every page that uses it.
- **Game picture switch**: whether a game syncs and shows pictures. On for DST only.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: On a fixed list of at least 30 DST craft and mob questions checked by hand against the wiki, 100% of shown pictures belong to the page their name means (zero wrong pictures).
- **SC-002**: On the same list, at least 90% of card names that are exact wiki page names with an infobox picture show it.
- **SC-003**: With the network off, every picture available after the last sync shows on the card.
- **SC-004**: The card text appears as fast as before; pictures appear with it, with no visible delay.
- **SC-005**: After the first sync that fills pictures, a later sync with no wiki changes takes at most 1 minute longer than before this feature.
- **SC-006**: Answers stay the same: the answer evaluation gives the same groundedness results before and after.
- **SC-007**: Sync for a game without pictures sends the same requests and stores the same data as before.

## Assumptions

- **Why infobox fields**: the DST wiki.gg site rejects the "page image" query (`prop=pageimages`), and its per-page file list includes every icon on the page (the Spider page lists Axe, Boomerang, …). The infobox picture is chosen by wiki editors for that page's subject, so it is the only exact source.
- **Metadata** comes from the wiki's file information query (`prop=imageinfo` with url, size, mime, sha1, timestamp and a 128 px thumbnail), in batches of 50 under the existing request limits and user agent.
- **Size** measured on the current DST data: 2,123 pages, 1,308 with an infobox picture, 1,035 distinct files. Sample 128 px thumbnails are 2–36 KB, so storage is about 15–20 MB, next to a 155 MB wiki file. The first fill is about 21 metadata requests and about 1,035 downloads; later syncs add about 21 metadata requests plus the changed files.
- **Storage**: pictures live in the game's single wiki data file (Constitution II), so they are updated and removed together with pages and the overlay loads them without opening the network.
- **Why download instead of linking or bundling**: linking to wiki URLs at display time needs the network for every card (6–8 pictures for a craft card), opens the overlay to an outside site and sends every question's subjects to it; bundling pictures in the app ships stale pictures and redistributes game art. Downloading during sync keeps cards offline and instant. The wiki URLs stay in the metadata for attribution and re-download.
- **One thumbnail size** (128 px) serves the title box and is scaled down for inline pictures; no separate high-DPI copy.
- **Sources as written by the model**: a raw material source gets a picture only when it is an exact page name ("Grass Tuft"); phrases ("dig up with a shovel") get none. The prose marking rule (FR-016) does not change the `source` field.
- **Why the model marks names**: the app could match prose against the about 3,672 names that have a picture, but 12 of them are common words (Fire, Log, Rock, Meat, Gold, Ice, Ash, Pig, Rain, Grass, Boat, Mast). The model knows which words are game things; the exact lookup still guards against wrong pages.
- The MCP server does not return pictures in this feature; it can reuse the DST lookup later.
- Infobox field names (`icon`, `image dst`, `image`) are DST wiki conventions; another game that wants pictures defines its own in its spec.
- Card schema fields are unchanged; prose fields carry the `[[Name]]` marks as plain text. The prompt becomes v2.
