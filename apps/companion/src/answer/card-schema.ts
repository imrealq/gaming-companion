// contracts/action-card.md
import { z } from 'zod';

const Text = z.string().trim().min(1);

export const CraftCard = z.object({
  type: z.literal('craft'),
  item: Text,
  station: Text.nullable(),
  directIngredients: z.array(z.object({ name: Text, qty: z.number().int().positive() })).min(1),
  rawMaterials: z.array(z.object({ name: Text, qty: z.number().int().positive(), source: Text })).min(1),
  steps: z.array(Text).min(1).max(4),
});

export const MobCard = z.object({
  type: z.literal('mob'),
  name: Text,
  health: Text.max(60).nullable(),
  damage: Text.max(60).nullable(),
  tactics: z.array(Text).min(1).max(3),
  drops: z.array(Text),
});

export const GenericCard = z.object({
  type: z.literal('generic'),
  title: Text,
  points: z.array(Text).min(1).max(3),
  notFound: z.boolean(),
});

export const ActionCard = z.discriminatedUnion('type', [CraftCard, MobCard, GenericCard]);

export type CraftCard = z.infer<typeof CraftCard>;
export type MobCard = z.infer<typeof MobCard>;
export type GenericCard = z.infer<typeof GenericCard>;
export type ActionCard = z.infer<typeof ActionCard>;

/** Tool parameters must be a top-level object, so the union sits under `card`. */
export const EMIT_CARD_PARAMS = z.object({ card: ActionCard });

const CARD_TYPES = ['craft', 'mob', 'generic'] as const;

/** Trims and lowercases `type`, and maps a value that starts with a valid type (`craftcard`) to it. */
export function coerceCardType(input: unknown): unknown {
  if (typeof input !== 'object' || input === null || !('type' in input)) return input;
  const raw = input.type;
  if (typeof raw !== 'string') return input;
  const normalized = raw.trim().toLowerCase();
  const match = CARD_TYPES.find(t => normalized.startsWith(t));
  return { ...input, type: match ?? normalized };
}

export function parseCard(input: unknown): { ok: true; card: ActionCard } | { ok: false; error: string } {
  const result = ActionCard.safeParse(coerceCardType(input));
  return result.success ? { ok: true, card: result.data } : { ok: false, error: z.prettifyError(result.error) };
}

export type Lang = 'vi' | 'en';

/** Built by the app, never by the model (data-model.md, Fallback card). */
export function fallbackCard(lang: Lang): GenericCard {
  return lang === 'vi'
    ? {
        type: 'generic',
        title: 'Không tạo được câu trả lời hợp lệ',
        points: ['Mô hình chưa trả về thẻ hợp lệ. Hãy thử hỏi lại hoặc hỏi cụ thể hơn.'],
        notFound: false,
      }
    : {
        type: 'generic',
        title: 'Could not produce a valid answer',
        points: ['The model did not return a valid card. Try again or ask a more specific question.'],
        notFound: false,
      };
}
