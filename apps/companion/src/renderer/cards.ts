// contracts/action-card.md, Rendering. Model text only ever goes in through textContent.
import type { ActionCard, Lang } from '../answer/card-schema.js';
import type { CardPicture } from '../shared/ipc-types.js';

const LABELS = {
  vi: { unknown: 'chưa rõ', station: 'Trạm chế tạo', ingredients: 'Nguyên liệu', raw: 'Nguyên liệu thô', steps: 'Các bước',
    health: 'Máu', damage: 'Sát thương', tactics: 'Chiến thuật', drops: 'Rơi ra', dismiss: 'Đóng', pin: 'Ghim' },
  en: { unknown: 'unknown', station: 'Station', ingredients: 'Ingredients', raw: 'Raw materials', steps: 'Steps',
    health: 'Health', damage: 'Damage', tactics: 'Tactics', drops: 'Drops', dismiss: 'Dismiss', pin: 'Pin' },
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function list(tag: 'ul' | 'ol', items: (string | Node)[][]): HTMLElement {
  const node = el(tag);
  for (const parts of items) {
    const li = el('li');
    li.append(...parts);
    node.append(li);
  }
  return node;
}

/** Spec 006 FR-013/FR-014: only `data:` raster images; a picture that fails to load is removed. */
const PICTURE_SRC = /^data:image\/(png|jpeg|webp|gif);base64,/;

type Pictures = Record<string, CardPicture>;

function picture(pictures: Pictures, name: string, className: string): HTMLImageElement[] {
  const p = Object.hasOwn(pictures, name) ? pictures[name] : undefined;
  if (!p || !PICTURE_SRC.test(p.src)) return [];
  const img = el('img', className);
  img.alt = name;
  img.title = p.pageTitle;
  img.addEventListener('error', () => img.remove());
  img.src = p.src;
  return [img];
}

/** Inline picture, then the name as text. */
function named(pictures: Pictures, name: string): (string | Node)[] {
  return [...picture(pictures, name, 'card__inline-picture'), name];
}

function title(pictures: Pictures, name: string): HTMLElement {
  const node = el('h2', 'card__title');
  node.append(...picture(pictures, name, 'card__picture'), name);
  return node;
}

function section(title: string, body: HTMLElement): HTMLElement {
  const node = el('section', 'card__section');
  node.append(el('h3', undefined, title), body);
  return node;
}

function field(label: string, value: string | (string | Node)[]): HTMLElement {
  const node = el('p', 'card__field');
  const span = el('span');
  span.append(...(typeof value === 'string' ? [value] : value));
  node.append(el('span', 'card__label', `${label}: `), span);
  return node;
}

/** Follow-up buttons carry `data-follow-up`; the overlay submits their text (US5). */
export function renderCard(card: ActionCard, lang: Lang, followUps: string[] = [], pictures: Pictures = {}): HTMLElement {
  const t = LABELS[lang];
  const root = el('article', `card card--${card.type}`);
  if (card.type === 'generic' && card.notFound) root.classList.add('card--not-found');

  const actions = el('div', 'card__actions');
  const pin = el('button', 'card__pin', t.pin);
  pin.dataset.action = 'pin';
  const dismiss = el('button', 'card__dismiss', t.dismiss);
  dismiss.dataset.action = 'dismiss';
  actions.append(pin, dismiss);

  switch (card.type) {
    case 'craft':
      root.append(
        title(pictures, card.item),
        field(t.station, card.station === null ? t.unknown : named(pictures, card.station)),
        section(t.ingredients, list('ul', card.directIngredients.map(i => [...named(pictures, i.name), ` × ${i.qty}`]))),
        section(t.raw, list('ul', card.rawMaterials.map((m) => {
          const source = el('span', 'card__source');
          source.append(...named(pictures, m.source));
          return [...named(pictures, m.name), ` × ${m.qty} (`, source, ')'];
        }))),
        section(t.steps, list('ol', card.steps.map(s => [s]))),
      );
      break;
    case 'mob':
      root.append(
        title(pictures, card.name),
        field(t.health, card.health ?? t.unknown),
        field(t.damage, card.damage ?? t.unknown),
        section(t.tactics, list('ul', card.tactics.map(s => [s]))),
      );
      if (card.drops.length > 0) root.append(section(t.drops, list('ul', card.drops.map(d => named(pictures, d)))));
      break;
    case 'generic':
      root.append(card.notFound ? el('h2', 'card__title', card.title) : title(pictures, card.title), list('ul', card.points.map(s => [s])));
      break;
  }
  const notFound = card.type === 'generic' && card.notFound;
  if (followUps.length > 0 && !notFound) {
    const box = el('div', 'follow-ups');
    for (const text of followUps.slice(0, 2)) {
      const button = el('button', undefined, text);
      button.dataset.followUp = text;
      box.append(button);
    }
    root.append(box);
  }
  root.append(actions);
  return root;
}
