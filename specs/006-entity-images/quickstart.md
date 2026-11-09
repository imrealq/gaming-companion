# Quickstart: Wiki Pictures on Answer Cards

## Automated

```sh
pnpm -r test    # offline: parser, migration, picture sync, reader, ask service, cards
pnpm -r lint
```

Cases the tests must cover, by spec item:

| Case | Spec |
|------|------|
| Parser: Spear → `Spear.png` (icon over image), Wilson → `image dst`, Cut Grass gallery → first entry, Grass multi-line gallery, Beefalo second infobox ignored, `File:` prefix and `_` normalized, `.svg`/`.ogg` rejected | FR-001, edge cases |
| v1 file opens read-only with no pictures; sync migrates it to v2 | R5 |
| First sync over an existing v1 copy fills pictures without fetching unchanged pages | FR-005 |
| sha1 change with unchanged page re-downloads; failed download keeps old bytes and counts | FR-006, FR-008 |
| Shared file kept while referenced; deleted when not | FR-007 |
| Game with no picture fields: no picture request in the fake fetch log | FR-000 |
| Name not exact (`Spears`, `dig up with a shovel`) → no picture; alias (`Grass Tuft`) → Grass picture | FR-012 |
| Renderer rejects a non-`data:image` src; broken image is removed | FR-013, FR-014 |

## Manual (real wiki)

1. Sync DST: `pnpm sync`. Expect the summary to report about 1,000
   pictures stored and the first run to take at most a few minutes longer than before.
2. Run sync again with no wiki changes. Expect about 21 extra metadata requests and 0 downloads
   (SC-005).
3. Turn the network off, start the companion, ask "chế tạo spear". Expect pictures for Spear,
   Twigs, Rope, Flint, Cut Grass and, if the source is written as "Grass Tuft", the grass tuft (SC-003).
4. Ask "đánh nhện thế nào". Expect the Spider picture and pictures for drops written as page names.
5. Ask "làm sao sống qua mùa đông". Expect no title picture (SC-003).
6. SC-001/SC-002: go through 30 craft and mob questions (keep the list next to the answer
   evaluation set), compare each shown picture with the page infobox. Zero wrong; at least 90% of
   exact page names with an infobox picture shown.
