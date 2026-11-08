# Contract: Action Card and `emit_card` Tool

The answer loop finishes only through the `emit_card` tool. Its arguments are `{ card: ActionCard }`
because tool parameters must be a top-level object and the card is a discriminated union.

```ts
// apps/companion/src/answer/card-schema.ts (shape, not final code)
const Text = z.string().trim().min(1);

const CraftCard = z.object({
  type: z.literal("craft"),
  item: Text,
  station: Text.nullable(),
  directIngredients: z.array(z.object({ name: Text, qty: z.number().int().positive() })).min(1),
  rawMaterials: z.array(z.object({ name: Text, qty: z.number().int().positive(), source: Text })).min(1),
  steps: z.array(Text).min(1).max(4),
});

const MobCard = z.object({
  type: z.literal("mob"),
  name: Text,
  health: Text.max(60).nullable(),   // short text, e.g. "4000" or "2000 (DS) / 4000"
  damage: Text.max(60).nullable(),   // e.g. "75 (player) / 150 (mobs)"
  tactics: z.array(Text).min(1).max(3),
  drops: z.array(Text),
});

const GenericCard = z.object({
  type: z.literal("generic"),
  title: Text,
  points: z.array(Text).min(1).max(3),
  notFound: z.boolean(),
});

export const ActionCard = z.discriminatedUnion("type", [CraftCard, MobCard, GenericCard]);
```

## Validation rules

1. Before parsing, `type` is trimmed and lowercased. A value that starts with a valid type (for
   example `craftcard`) becomes that type. The reference app saw this from real models.
2. A parse failure counts as one invalid attempt. The zod error message goes back to the model as the
   tool result, and the model may call `emit_card` once more.
3. A second failure, a plain-text reply or a call to an unknown tool after the budget runs out
   produces the fallback card (see [data-model.md](../data-model.md)).
4. Word-count limits from the reference app are not enforced by the schema. Vietnamese sentences are
   longer by word count, so the prompt asks for short entries instead.

## Rendering contract

| Card | Shows |
|------|-------|
| craft | item, station (or "unknown"), direct ingredients with quantities, raw materials with quantities and sources, numbered steps |
| mob | name, health, damage (each text as given, or "unknown"), tactics, drops |
| generic | title and points. With `notFound: true`, it uses the not-found style and gives no follow-ups. |

All cards show up to 2 follow-up suggestions, a dismiss control and a pin control.
