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

Steps, tactics and points get none.

## Rendering

- Title: picture in a 48×48 box before the title text. Inline: 20×20 box before the entry text.
  `object-fit: contain`, pixelated scaling for images up to 64 px.
- `alt` is the name; `title` is the page title. Created with `createElement('img')`, `src` set only
  when it matches `^data:image/(png|jpeg|webp|gif);base64,`.
- `error` event on an image removes the element (FR-014).
- CSP: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:`.
