import { describe, expect, it } from 'vitest';
import { cardNames, proseNames, stripMarks } from '../src/answer/card-names.js';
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

  it('adds names the model marked in steps, tactics and points', () => {
    expect(cardNames({ ...craft, steps: ['Hái 3 [[Cut Grass]] từ [[Grass Tuft]]', 'Chế tạo ở [[Alchemy Engine]]'] }))
      .toEqual(['Spear', 'Science Machine', 'Twigs', 'Rope', 'Flint', 'Sapling', 'Cut Grass', 'Grass Tuft', 'Alchemy Engine']);
    const mob: ActionCard = { type: 'mob', name: 'Spider', health: null, damage: null, tactics: ['Mặc [[Football Helmet]]'], drops: [] };
    expect(cardNames(mob)).toEqual(['Spider', 'Football Helmet']);
    const generic: ActionCard = { type: 'generic', title: 'Winter', points: ['Đốt [[Campfire]]'], notFound: false };
    expect(cardNames(generic)).toEqual(['Winter', 'Campfire']);
    expect(cardNames({ ...generic, notFound: true })).toEqual([]);
  });
});

describe('prose marks', () => {
  const line = 'Hái 3 [[Cut Grass]] từ [[Grass Tuft]] và [[Cut Grass]]';

  it('lists marked names once, in order', () => {
    expect(proseNames(line)).toEqual(['Cut Grass', 'Grass Tuft']);
  });

  it('removes the brackets for display', () => {
    expect(stripMarks(line)).toBe('Hái 3 Cut Grass từ Grass Tuft và Cut Grass');
  });

  it('leaves text that is not a mark as written', () => {
    for (const text of ['[[ ]] x', '[[a|b]]', 'unclosed [[x', `[[${'a'.repeat(81)}]]`, 'plain']) {
      expect(proseNames(text)).toEqual([]);
      expect(stripMarks(text)).toBe(text);
    }
  });

  it('trims spaces inside a mark', () => {
    expect(proseNames('[[ Twigs ]]')).toEqual(['Twigs']);
    expect(stripMarks('Lấy [[ Twigs ]]')).toBe('Lấy Twigs');
  });
});
