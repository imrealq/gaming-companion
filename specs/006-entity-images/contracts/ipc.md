# Contract: IPC and Card Rendering Changes

Changes to [002 contracts/ipc.md](../../002-companion-overlay/contracts/ipc.md) and
[002 contracts/action-card.md](../../002-companion-overlay/contracts/action-card.md).

## AskResult

```ts
export interface CardPicture {
  src: string;       // data:image/(png|jpeg|webp|gif);base64,...
  width: number;
  height: number;
  pageTitle: string;
}

export type AskResult
  = | { status: 'ok'; requestId: string; card: ActionCard; followUps: string[]; usedFallback: boolean;
        pictures: Record<string, CardPicture> } // NEW, keyed by the name as written on the card
    | ...unchanged
```

`pictures` is `{}` for games without pictures, for the fallback card, and when the lookup fails (the
failure is logged; the card is still returned).

## Names that get a picture

| Card | Names |
|------|-------|
| craft | `item` (title), `station`, `directIngredients[].name`, `rawMaterials[].name`, `rawMaterials[].source` |
| mob | `name` (title), `drops[]` |
| generic | `title` (not when `notFound`) |

Steps, tactics and generic points: every `[[Name]]` the model marked (FR-016), in order, once
per line. Brackets are removed before display; up to 3 resolved pictures (160 px) trail each line; with more, all of them sit at 120 px in a gallery below it.

## Rendering

- Title: 64×64 picture on the right of the title text, so the text does not move.
- List entries (ingredients, raw materials, drops): a fixed 40×40 slot before the text holds the
  entry's picture, or stays empty when it has none, so every line's text starts at the same x. A card
  with no pictures at all gets no slots.
- Other names on a line (raw material source, station): 32×32 pictures at the end of the line, never
  inside the text.
- `object-fit: contain`, smooth scaling (no `pixelated`: it only suits upscaled pixel art). Sizes
  chosen from a side-by-side preview with real DST pictures (20 px and 24 px were too small to tell
  apart).
- `alt` is the name; `title` is the page title. Created with `createElement('img')`, `src` set only
  when it matches `^data:image/(png|jpeg|webp|gif);base64,`.
- `error` event on a lead picture replaces it with the empty slot; on other pictures it removes them (FR-014).
- CSP: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:`.
