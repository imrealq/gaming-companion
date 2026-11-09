import { describe, expect, it } from 'vitest';
import type { ActionCard } from '../src/answer/card-schema.js';
import { suggestFollowUps } from '../src/answer/follow-ups.js';

const craft: ActionCard = {
  type: 'craft', item: 'Spear', station: null,
  directIngredients: [{ name: 'Rope', qty: 1 }],
  rawMaterials: [
    { name: 'Cut Grass', qty: 3, source: 'a' }, { name: 'Cut Grass', qty: 1, source: 'b' },
    { name: 'Flint', qty: 1, source: 'c' }, { name: 'Twigs', qty: 2, source: 'd' },
  ],
  steps: ['x'],
};
const mob: ActionCard = { type: 'mob', name: 'Spider', health: '100', damage: '20', tactics: ['x'], drops: ['Monster Meat', 'Monster Meat', 'Silk', 'Spider Gland'] };

describe('suggestFollowUps', () => {
  it('asks where to find the first 2 distinct raw materials', () => {
    expect(suggestFollowUps(craft, 'vi')).toEqual(['Kiếm Cut Grass ở đâu?', 'Kiếm Flint ở đâu?']);
    expect(suggestFollowUps(craft, 'en')).toEqual(['Where do I find Cut Grass?', 'Where do I find Flint?']);
  });

  it('asks what the first 2 distinct drops are used for', () => {
    expect(suggestFollowUps(mob, 'vi')).toEqual(['Monster Meat dùng để làm gì?', 'Silk dùng để làm gì?']);
    expect(suggestFollowUps(mob, 'en')).toEqual(['What is Monster Meat used for?', 'What is Silk used for?']);
  });

  it('drops the rate or count the wiki writes after a name', () => {
    const shown = { ...mob, drops: ['Monster Meat (50%)', 'Meat x8', 'Silk ×2'] } as ActionCard;
    expect(suggestFollowUps(shown, 'vi')).toEqual(['Monster Meat dùng để làm gì?', 'Meat dùng để làm gì?']);
    const deduped = { ...mob, drops: ['Monster Meat (50%)', 'Monster Meat (25%)', 'Silk'] } as ActionCard;
    expect(suggestFollowUps(deduped, 'en')).toEqual(['What is Monster Meat used for?', 'What is Silk used for?']);
  });

  it('gives nothing for generic cards', () => {
    expect(suggestFollowUps({ type: 'generic', title: 't', points: ['p'], notFound: false }, 'en')).toEqual([]);
  });
});
