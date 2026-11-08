// US5: up to 2 suggestions built from the card itself, with no model call.
import type { ActionCard, Lang } from './card-schema.js';

const MAX = 2;

export function suggestFollowUps(card: ActionCard, lang: Lang): string[] {
  const names = card.type === 'craft' ? card.rawMaterials.map(m => m.name) : card.type === 'mob' ? card.drops : [];
  const distinct = [...new Set(names)].slice(0, MAX);
  if (card.type === 'craft') return distinct.map(n => (lang === 'vi' ? `Kiếm ${n} ở đâu?` : `Where do I find ${n}?`));
  return distinct.map(n => (lang === 'vi' ? `${n} dùng để làm gì?` : `What is ${n} used for?`));
}
