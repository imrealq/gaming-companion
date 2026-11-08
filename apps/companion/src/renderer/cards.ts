// contracts/action-card.md, Rendering. Model text only ever goes in through textContent.
import type { ActionCard, Lang } from '../answer/card-schema.js';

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

function list(tag: 'ul' | 'ol', items: string[]): HTMLElement {
  const node = el(tag);
  for (const item of items) node.append(el('li', undefined, item));
  return node;
}

function section(title: string, body: HTMLElement): HTMLElement {
  const node = el('section', 'card__section');
  node.append(el('h3', undefined, title), body);
  return node;
}

function field(label: string, value: string): HTMLElement {
  const node = el('p', 'card__field');
  node.append(el('span', 'card__label', `${label}: `), el('span', undefined, value));
  return node;
}

/** Follow-up buttons carry `data-follow-up`; the overlay submits their text (US5). */
export function renderCard(card: ActionCard, lang: Lang, followUps: string[] = []): HTMLElement {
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
        el('h2', 'card__title', card.item),
        field(t.station, card.station ?? t.unknown),
        section(t.ingredients, list('ul', card.directIngredients.map(i => `${i.name} × ${i.qty}`))),
        section(t.raw, list('ul', card.rawMaterials.map(m => `${m.name} × ${m.qty} (${m.source})`))),
        section(t.steps, list('ol', card.steps)),
      );
      break;
    case 'mob':
      root.append(
        el('h2', 'card__title', card.name),
        field(t.health, card.health ?? t.unknown),
        field(t.damage, card.damage ?? t.unknown),
        section(t.tactics, list('ul', card.tactics)),
      );
      if (card.drops.length > 0) root.append(section(t.drops, list('ul', card.drops)));
      break;
    case 'generic':
      root.append(el('h2', 'card__title', card.title), list('ul', card.points));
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
