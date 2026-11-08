import { describe, expect, it } from 'vitest';
import { coerceCardType, fallbackCard, parseCard } from '../src/answer/card-schema.js';

const craft = {
  type: 'craft', item: 'Spear', station: 'Science Machine',
  directIngredients: [{ name: 'Rope', qty: 1 }, { name: 'Flint', qty: 1 }, { name: 'Twigs', qty: 2 }],
  rawMaterials: [{ name: 'Cut Grass', qty: 3, source: 'Grass Tuft' }],
  steps: ['Build a Science Machine', 'Craft Spear'],
};
const mob = {
  type: 'mob', name: 'Deerclops', health: '4000', damage: '75 (player) / 150 (mobs)',
  tactics: ['Kite it'], drops: ['Deerclops Eyeball'],
};
const generic = { type: 'generic', title: 'Winter', points: ['Stay warm'], notFound: false };

function error(input: unknown): string {
  const result = parseCard(input);
  expect(result.ok).toBe(false);
  return result.ok ? '' : result.error;
}

describe('parseCard', () => {
  it('parses each valid card type', () => {
    expect(parseCard(craft)).toEqual({ ok: true, card: craft });
    expect(parseCard(mob)).toEqual({ ok: true, card: mob });
    expect(parseCard(generic)).toEqual({ ok: true, card: generic });
  });

  it('accepts a null station and null mob numbers', () => {
    expect(parseCard({ ...craft, station: null }).ok).toBe(true);
    expect(parseCard({ ...mob, health: null, damage: null }).ok).toBe(true);
  });

  it('requires a positive integer qty', () => {
    error({ ...craft, directIngredients: [{ name: 'Rope', qty: 0 }] });
    error({ ...craft, rawMaterials: [{ name: 'Grass', qty: 1.5, source: 'x' }] });
  });

  it('limits craft steps to 1–4', () => {
    error({ ...craft, steps: [] });
    error({ ...craft, steps: ['a', 'b', 'c', 'd', 'e'] });
  });

  it('limits mob tactics to 1–3 and health/damage to 60 characters', () => {
    error({ ...mob, tactics: [] });
    error({ ...mob, tactics: ['a', 'b', 'c', 'd'] });
    error({ ...mob, health: 'x'.repeat(61) });
  });

  it('limits generic points to 1–3 and requires notFound', () => {
    error({ ...generic, points: [] });
    error({ ...generic, points: ['a', 'b', 'c', 'd'] });
    error({ type: 'generic', title: 'Winter', points: ['Stay warm'] });
  });

  it('rejects blank strings', () => {
    error({ ...craft, item: '   ' });
    error({ ...mob, tactics: [' '] });
  });

  it('coerces the card type before parsing', () => {
    expect(parseCard({ ...craft, type: ' Craft ' }).ok).toBe(true);
    expect(parseCard({ ...craft, type: 'craftcard' }).ok).toBe(true);
    error({ ...craft, type: 'weapon' });
  });
});

describe('coerceCardType', () => {
  it('normalizes known prefixes and leaves other values alone', () => {
    expect(coerceCardType({ type: ' Craft ' })).toEqual({ type: 'craft' });
    expect(coerceCardType({ type: 'craftcard' })).toEqual({ type: 'craft' });
    expect(coerceCardType({ type: 'weapon' })).toEqual({ type: 'weapon' });
    expect(coerceCardType('x')).toBe('x');
  });
});

describe('fallbackCard', () => {
  it('is a valid generic card with notFound false', () => {
    for (const lang of ['vi', 'en'] as const) {
      const card = fallbackCard(lang);
      expect(card.type).toBe('generic');
      expect(card.notFound).toBe(false);
      expect(parseCard(card).ok).toBe(true);
    }
  });
});
