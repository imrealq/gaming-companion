import { describe, expect, it } from 'vitest';
import type { ActionCard } from '../../src/answer/card-schema.js';
import { renderCard } from '../../src/renderer/cards.js';

const craft: ActionCard = {
  type: 'craft', item: 'Spear', station: null,
  directIngredients: [{ name: 'Rope', qty: 1 }, { name: 'Twigs', qty: 2 }],
  rawMaterials: [{ name: 'Cut Grass', qty: 3, source: 'Grass Tuft' }],
  steps: ['Step one', 'Step two'],
};
const mob: ActionCard = { type: 'mob', name: 'Deerclops', health: '4000', damage: null, tactics: ['Kite'], drops: ['Eyeball'] };
const generic: ActionCard = { type: 'generic', title: 'Winter', points: ['Stay warm', 'Wear a hat'], notFound: false };

const text = (el: HTMLElement) => el.textContent ?? '';

describe('renderCard', () => {
  it('renders a craft card', () => {
    const el = renderCard(craft, 'vi');
    expect(text(el)).toContain('Spear');
    expect(text(el)).toContain('chưa rõ');
    expect(text(el)).toMatch(/Rope\s*×\s*1/);
    expect(text(el)).toMatch(/Cut Grass\s*×\s*3/);
    expect(text(el)).toContain('Grass Tuft');
    expect(el.querySelectorAll('ol li')).toHaveLength(2);
  });

  it('shows unknown in English', () => {
    expect(text(renderCard(craft, 'en'))).toContain('unknown');
  });

  it('renders a mob card', () => {
    const el = renderCard(mob, 'en');
    for (const s of ['Deerclops', '4000', 'unknown', 'Kite', 'Eyeball']) expect(text(el)).toContain(s);
  });

  it('renders a generic card and the not-found style', () => {
    const el = renderCard(generic, 'en');
    expect(text(el)).toContain('Winter');
    expect(el.querySelectorAll('li')).toHaveLength(2);
    expect(el.classList.contains('card--not-found')).toBe(false);
    expect(renderCard({ ...generic, notFound: true }, 'en').classList.contains('card--not-found')).toBe(true);
  });

  it('has dismiss and pin buttons', () => {
    for (const card of [craft, mob, generic]) {
      const el = renderCard(card, 'en');
      expect(el.querySelector('[data-action="dismiss"]')).not.toBeNull();
      expect(el.querySelector('[data-action="pin"]')).not.toBeNull();
    }
  });

  it('inserts model text as text, never as HTML', () => {
    const el = renderCard({ ...generic, title: '<img src=x onerror=alert(1)>' }, 'en');
    expect(el.querySelector('img')).toBeNull();
    expect(text(el)).toContain('<img src=x');
  });
});
