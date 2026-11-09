// contracts/action-card.md, Rendering. Model text only ever goes in through textContent.
import { proseNames, stripMarks } from '../answer/card-names.js';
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
    if (parts.some(p => p instanceof HTMLElement && p.classList.contains('card__text'))) li.className = 'card__row';
    node.append(li);
  }
  return node;
}

/** Spec 006 FR-013/FR-014: only `data:` raster images. */
const PICTURE_SRC = /^data:image\/(png|jpeg|webp|gif);base64,/;

type Pictures = Record<string, CardPicture>;

function picture(pictures: Pictures, name: string, className: string): HTMLImageElement[] {
  const p = Object.hasOwn(pictures, name) ? pictures[name] : undefined;
  if (!p || !PICTURE_SRC.test(p.src)) return [];
  const img = el('img', className);
  img.alt = name;
  img.title = p.pageTitle;
  // A failed lead picture leaves its empty slot, so the text stays aligned (FR-014).
  img.addEventListener('error', () => (className === 'card__lead-picture' ? img.replaceWith(el('span', 'card__slot')) : img.remove()));
  img.src = p.src;
  return [img];
}

/** Spec 006 FR-013: the lead picture (160 px) sits in a fixed slot so text lines up; pictures of
 *  other names on the line trail at the end (160 px). Cards without any picture get no slot. */
function row(pictures: Pictures, lead: string, text: string, trail: string[] = []): (string | Node)[] {
  if (Object.keys(pictures).length === 0) return [text];
  const slot = picture(pictures, lead, 'card__lead-picture');
  return [
    slot[0] ?? el('span', 'card__slot'),
    el('span', 'card__text', text),
    ...trail.flatMap(name => picture(pictures, name, 'card__trail-picture')),
  ];
}

/** FR-017/FR-018: a prose line without its `[[ ]]` marks. Up to 3 marked names' pictures sit at the end
 *  of the line; with more, all of them go in a gallery below the text. */
const MAX_TRAIL_PICTURES = 3;

function prose(pictures: Pictures, line: string): (string | Node)[] {
  const text = stripMarks(line);
  const trail = proseNames(line).flatMap(name => picture(pictures, name, 'card__trail-picture'));
  if (trail.length === 0) return [text];
  const node = el('span', 'card__prose');
  if (trail.length <= MAX_TRAIL_PICTURES) {
    node.append(el('span', 'card__text', text), ...trail);
  }
  else {
    node.classList.add('card__prose--many');
    const gallery = el('span', 'card__gallery');
    gallery.append(...trail);
    node.append(el('span', 'card__text', text), gallery);
  }
  return [node];
}

/** The title picture (224 px) sits on the right, so the title text does not move. */
function title(pictures: Pictures, name: string): HTMLElement {
  const node = el('h2', 'card__title');
  node.append(el('span', undefined, name), ...picture(pictures, name, 'card__picture'));
  return node;
}

function section(title: string, body: HTMLElement): HTMLElement {
  const node = el('section', 'card__section');
  node.append(el('h3', undefined, title), body);
  return node;
}

function field(label: string, value: string, trail: Node[] = []): HTMLElement {
  const node = el('p', 'card__field');
  node.append(el('span', 'card__label', `${label}: `), el('span', undefined, value), ...trail);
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
        field(t.station, card.station ?? t.unknown, card.station === null ? [] : picture(pictures, card.station, 'card__trail-picture')),
        section(t.ingredients, list('ul', card.directIngredients.map(i => row(pictures, i.name, `${i.name} × ${i.qty}`)))),
        section(t.raw, list('ul', card.rawMaterials.map(m => row(pictures, m.name, `${m.name} × ${m.qty} (${m.source})`, [m.source])))),
        section(t.steps, list('ol', card.steps.map(s => prose(pictures, s)))),
      );
      break;
    case 'mob':
      root.append(
        title(pictures, card.name),
        field(t.health, card.health ?? t.unknown),
        field(t.damage, card.damage ?? t.unknown),
        section(t.tactics, list('ul', card.tactics.map(s => prose(pictures, s)))),
      );
      if (card.drops.length > 0) root.append(section(t.drops, list('ul', card.drops.map(d => row(pictures, d, d)))));
      break;
    case 'generic':
      root.append(card.notFound ? el('h2', 'card__title', card.title) : title(pictures, card.title), list('ul', card.points.map(s => prose(pictures, s))));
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
