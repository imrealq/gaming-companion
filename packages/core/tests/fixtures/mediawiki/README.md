# MediaWiki fixture responses

Trimmed responses from `https://dontstarve.wiki.gg/api.php` (`formatversion=2`), with page content
shortened (CC BY-SA 4.0, see the wiki). Used by `tests/source/mediawiki.test.ts`.

- `allpages-1.json` / `allpages-2.json`: `generator=allpages&prop=info|redirects`, split by `continue`.
  They include the DST selection cases from research R1: `Deerclops` + `Deerclops/DST` (over 500
  bytes, shadows the base), `Spider` + a `Spider/DST` stub (500 bytes or less, does not shadow),
  `Boards` (exclusivity list with DST), `Cutlass` (Shipwrecked only), `Wilson` (no marker) and the
  redirect `Board` → `Boards`.
- `revisions-batch.json`: `prop=revisions&rvprop=ids|timestamp|content&rvslots=main`, including a
  missing page.
- `error-429.json` / `error-500.json`: error responses (status, headers, body).
