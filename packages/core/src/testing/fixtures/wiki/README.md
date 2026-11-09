# Fixture wiki pages

`pages.json` holds short excerpts adapted from the [Don't Starve Wiki](https://dontstarve.wiki.gg)
pages Boards, Log, Rope, Deerclops/DST, Spider/DST, Science Machine, Winter and Campfire. The wiki's
content is licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and these
excerpts are shared under the same license. Each page's source is
`https://dontstarve.wiki.gg/wiki/<Title>`.

The excerpts are shortened and are only used by tests (`createFixtureDb()`).

Spec 006: `createFixtureDb()` also stores a picture (a generated 2×2 PNG, not wiki art) for Boards,
Log, Rope and Science Machine, so readers and the app can be tested without a picture sync.
