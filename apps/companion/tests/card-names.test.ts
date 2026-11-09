import { describe, expect, it } from 'vitest';
import { cardNames } from '../src/answer/card-names.js';
import type { ActionCard } from '../src/answer/card-schema.js';

const craft: ActionCard = {
  type: 'craft', item: 'Spear', station: 'Science Machine',
  directIngredients: [{ name: 'Twigs', qty: 2 }, { name: 'Rope', qty: 1 }, { name: 'Flint', qty: 1 }],
  rawMaterials: [{ name: 'Twigs', qty: 2, source: 'Sapling' }, { name: 'Cut Grass', qty: 3, source: 'Grass Tuft' }],
  steps: ['Pick Cut Grass', 'Craft Rope'],
};

describe('cardNames', () => {
  it('lists every name on a craft card once, in card order', () => {
    expect(cardNames(craft)).toEqual(['Spear', 'Science Machine', 'Twigs', 'Rope', 'Flint', 'Sapling', 'Cut Grass', 'Grass Tuft']);
  });

  it('skips a missing station and never includes steps', () => {
    const names = cardNames({ ...craft, station: null });
    expect(names).not.toContain('Science Machine');
    expect(names).not.toContain('Pick Cut Grass');
  });

  it('lists the generic title unless the card is not found, never the points', () => {
    const generic: ActionCard = { type: 'generic', title: 'Winter', points: ['Stay warm'], notFound: false };
    expect(cardNames(generic)).toEqual(['Winter']);
    expect(cardNames({ ...generic, notFound: true })).toEqual([]);
  });

  it('lists the mob name and each drop once, never the tactics', () => {
    const mob: ActionCard = { type: 'mob', name: 'Spider', health: '100', damage: '20', tactics: ['Kite it'], drops: ['Monster Meat', 'Silk', 'Silk'] };
    expect(cardNames(mob)).toEqual(['Spider', 'Monster Meat', 'Silk']);
  });
});
