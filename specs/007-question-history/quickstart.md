# Quickstart: Recent Question History

## Automated

```sh
pnpm --filter @gaming-companion/companion test
```

Expected to cover: 10-per-game cap, duplicate replace, error/stale not recorded, broken file →
empty list, invalid card dropped, open makes no model call (scripted provider records zero turns),
renderer list shows only with an empty box and opens with Arrow Down + Enter.

## Manual (real app)

Prerequisites: synced DST wiki, valid key, app built and running (`pnpm --filter @gaming-companion/companion start`).

1. Ask 3 questions, press Esc and open the overlay again → empty box, no card, the 3 listed newest first (US1.1, FR-010).
2. Type a letter → the list hides (US1.3).
3. Arrow Down, Enter on the oldest → its card appears at once with pictures, time and "Ask again"; the log shows no new ask (US2.1–2, SC-001, SC-002).
4. Click "Ask again" → "Searching the wiki", then a fresh card; the entry moves to the top (US2.3).
5. Ask the same question with different case → still one entry (FR-006).
6. Turn off the network and ask → error; the list is unchanged (FR-007).
7. Quit and restart the app → the list is still there (SC-005).
8. Write `{` into `<userData>/history.json` and restart → empty list, overlay works (SC-004).
9. Ask 11 questions → only 10 listed (US1.2).

`<userData>` on Linux is `~/.config/@gaming-companion/companion` (next to `settings.json`).
