import { describe, expect, it } from 'vitest';
import type { ActionCard } from '../../src/answer/card-schema.js';
import { answeredAgo, renderCard } from '../../src/renderer/cards.js';
import type { CardPicture } from '../../src/shared/ipc-types.js';

const craft: ActionCard = {
  type: 'craft', item: 'Spear', station: null,
  directIngredients: [{ name: 'Rope', qty: 1 }, { name: 'Twigs', qty: 2 }],
  rawMaterials: [{ name: 'Cut Grass', qty: 3, source: 'Grass Tuft' }],
  steps: ['Step one', 'Step two'],
};
const mob: ActionCard = { type: 'mob', name: 'Deerclops', health: '4000', damage: null, tactics: ['Kite'], drops: ['Eyeball'] };
const generic: ActionCard = { type: 'generic', title: 'Winter', points: ['Stay warm', 'Wear a hat'], notFound: false };

const text = (el: HTMLElement) => el.textContent ?? '';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const pic = (pageTitle: string, src = PNG): CardPicture => ({ src, width: 64, height: 64, pageTitle });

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

  it('shows the title picture and inline pictures on a craft card', () => {
    const el = renderCard(craft, 'en', [], { 'Spear': pic('Spear'), 'Twigs': pic('Twigs'), 'Grass Tuft': pic('Grass') });
    const title = el.querySelector<HTMLElement>('.card__title')!;
    const head = title.querySelector<HTMLImageElement>('img.card__picture');
    expect(title.lastElementChild).toBe(head);
    expect(head?.getAttribute('src')).toBe(PNG);
    expect(head?.alt).toBe('Spear');
    expect(head?.title).toBe('Spear');
    expect(text(title)).toBe('Spear');

    const items = [...el.querySelectorAll('li')];
    const twigs = items.find(li => text(li).startsWith('Twigs'))!;
    expect(twigs.firstElementChild?.matches('img.card__lead-picture')).toBe(true);
    // A name without a picture keeps an empty slot, so its text lines up with the others.
    const rope = items.find(li => text(li).startsWith('Rope'))!;
    expect(rope.querySelector('img')).toBeNull();
    expect(rope.firstElementChild?.matches('span.card__slot')).toBe(true);
    // The source's picture trails at the end of the raw material line.
    const raw = items.find(li => text(li).startsWith('Cut Grass'))!;
    expect(raw.lastElementChild?.matches('img.card__trail-picture[alt="Grass Tuft"]')).toBe(true);
    expect((raw.lastElementChild as HTMLImageElement).title).toBe('Grass');
    expect(text(raw)).toBe('Cut Grass × 3 (Grass Tuft)');
  });

  it('renders no pictures and no empty slots when none are given', () => {
    const el = renderCard(craft, 'en');
    expect(el.querySelector('img, .card__slot, .card__row')).toBeNull();
  });

  it('shows the station picture at the end of the station line', () => {
    const el = renderCard({ ...craft, station: 'Science Machine' }, 'en', [], { 'Science Machine': pic('Science Machine') });
    expect(el.querySelector('.card__field')?.lastElementChild?.matches('img.card__trail-picture')).toBe(true);
  });

  it('rejects pictures that are not data: raster images', () => {
    const el = renderCard(craft, 'en', [], {
      'Spear': pic('Spear', 'https://dontstarve.wiki.gg/images/Spear.png'),
      'Twigs': pic('Twigs', 'data:image/svg+xml;base64,PHN2Zz4='),
      'Cut Grass': pic('Cut Grass', 'javascript:alert(1)'),
    });
    expect(el.querySelector('img')).toBeNull();
  });

  it('replaces a picture that fails to load with an empty slot and keeps the text', () => {
    const el = renderCard(craft, 'en', [], { Twigs: pic('Twigs') });
    const img = el.querySelector('img')!;
    const li = img.closest('li')!;
    img.dispatchEvent(new Event('error'));
    expect(el.querySelector('img')).toBeNull();
    expect(li.firstElementChild?.matches('span.card__slot')).toBe(true);
    expect(text(el)).toMatch(/Twigs\s*×\s*2/);
  });

  it('shows the title picture on a generic card', () => {
    const el = renderCard(generic, 'en', [], { Winter: pic('Winter') });
    expect(el.querySelector('.card__title img.card__picture')).not.toBeNull();
  });

  it('shows the mob picture and a picture per drop', () => {
    const el = renderCard(mob, 'en', [], { Deerclops: pic('Deerclops/DST'), Eyeball: pic('Deerclops Eyeball') });
    expect(el.querySelector<HTMLImageElement>('.card__title img.card__picture')?.title).toBe('Deerclops/DST');
    const drop = [...el.querySelectorAll('li')].find(li => text(li) === 'Eyeball')!;
    expect(drop.querySelector('img.card__lead-picture')).not.toBeNull();
    expect([...el.querySelectorAll('li')].find(li => text(li) === 'Kite')!.querySelector('img')).toBeNull();
  });

  it('shows marked prose without brackets and its pictures at the end of the line', () => {
    const steps = ['Hái 3 [[Cut Grass]] từ [[Grass Tuft]]', '[[Twigs]], [[Rope]], [[Flint]], [[Spear]] cùng lúc', 'Đào bằng [[dig up]]'];
    const el = renderCard({ ...craft, steps }, 'vi', [], {
      'Cut Grass': pic('Cut Grass'), 'Grass Tuft': pic('Grass'), 'Twigs': pic('Twigs'), 'Rope': pic('Rope'),
      'Flint': pic('Flint'), 'Spear': pic('Spear'),
    });
    const [first, second, third] = [...el.querySelectorAll<HTMLElement>('ol li')];
    expect(text(first!)).toBe('Hái 3 Cut Grass từ Grass Tuft');
    expect([...first!.querySelectorAll('img.card__trail-picture')].map(i => (i as HTMLImageElement).alt)).toEqual(['Cut Grass', 'Grass Tuft']);
    expect(first!.querySelector('.card__gallery')).toBeNull();
    // More than 3 pictures: all of them, in a gallery below the text.
    expect([...second!.querySelectorAll('.card__gallery img')].map(i => (i as HTMLImageElement).alt)).toEqual(['Twigs', 'Rope', 'Flint', 'Spear']);
    expect(text(third!)).toBe('Đào bằng dig up');
    expect(third!.querySelector('img')).toBeNull();
    expect(text(el)).not.toContain('[[');
  });

  it('shows marked tactics and points the same way', () => {
    const m = renderCard({ ...mob, tactics: ['Mặc [[Football Helmet]]'] }, 'vi', [], { 'Football Helmet': pic('Football Helmet') });
    expect(text(m)).toContain('Mặc Football Helmet');
    expect(m.querySelector('img[alt="Football Helmet"]')?.classList.contains('card__trail-picture')).toBe(true);
    const g = renderCard({ ...generic, points: ['Đốt [[Campfire]]'] }, 'vi', [], { Campfire: pic('Campfire') });
    expect(text(g)).toContain('Đốt Campfire');
    expect(g.querySelector('img[alt="Campfire"]')).not.toBeNull();
  });

  it('removes brackets even when the card has no pictures', () => {
    expect(text(renderCard({ ...generic, points: ['Đốt [[Campfire]]'] }, 'vi'))).toContain('Đốt Campfire');
  });
});

describe('a card opened from history (007 US2)', () => {
  const now = Date.parse('2026-11-09T10:00:00.000Z');
  const ago = (ms: number) => new Date(now - ms).toISOString();

  it('formats the answer time in English only (research R7)', () => {
    expect(answeredAgo(ago(5 * 60_000), now)).toBe('5 min. ago');
    expect(answeredAgo(ago(10_000), now)).toBe('1 min. ago');
    expect(answeredAgo(ago(3 * 3_600_000), now)).toBe('3 hr. ago');
    expect(answeredAgo(ago(2 * 86_400_000), now)).toBe(new Date(ago(2 * 86_400_000)).toLocaleDateString('en'));
  });

  it('shows only the English time and Ask again when answeredAt is given, even on a Vietnamese card', () => {
    const opened = renderCard(craft, 'vi', [], {}, new Date().toISOString());
    expect(opened.querySelector('.card__answered')?.textContent).toBe('1 min. ago');
    expect(opened.querySelector('[data-action="ask-again"]')?.getAttribute('data-tip')).toBe('Hỏi lại');
    // The bar is on top: Back first on the left (FR-012), the other actions on the right.
    expect(opened.firstElementChild?.className).toBe('card__bar');
    expect(opened.querySelector('.card__bar-left')?.firstElementChild?.getAttribute('data-tip')).toBe('Back');
    expect([...opened.querySelectorAll('.card__bar-right [data-action]')].map(b => b.getAttribute('data-action'))).toEqual(['ask-again', 'pin', 'dismiss']);
    const fresh = renderCard(craft, 'vi');
    expect(fresh.querySelector('.card__answered')).toBeNull();
    expect(fresh.querySelector('[data-action="ask-again"]')).toBeNull();
    expect(fresh.querySelector('[data-action="back"]')).toBeNull();
    expect(fresh.firstElementChild?.className).toBe('card__bar');
    expect([...fresh.querySelectorAll('.card__bar-right [data-action]')].map(b => b.getAttribute('data-action'))).toEqual(['pin', 'dismiss']);
  });

  it('icon buttons show text only as a tooltip and an accessible name', () => {
    const pin = renderCard(craft, 'vi').querySelector<HTMLButtonElement>('[data-action="pin"]')!;
    expect(pin.textContent).toBe('');
    expect(pin.getAttribute('data-tip')).toBe('Ghim');
    expect(pin.getAttribute('aria-label')).toBe('Ghim');
    expect(pin.querySelector('svg rect')).not.toBeNull();
  });
});
