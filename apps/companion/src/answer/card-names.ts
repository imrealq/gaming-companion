// Spec 006 contracts/ipc.md, "Names that get a picture". Prose (steps, tactics, points) is never scanned.
import type { ActionCard } from './card-schema.js';

export function cardNames(card: ActionCard): string[] {
  const names: (string | null)[] = [];
  switch (card.type) {
    case 'craft':
      names.push(card.item, card.station, ...card.directIngredients.map(i => i.name));
      for (const m of card.rawMaterials) names.push(m.name, m.source);
      break;
    case 'mob':
      names.push(card.name, ...card.drops);
      break;
    case 'generic':
      if (!card.notFound) names.push(card.title);
      break;
  }
  return [...new Set(names.filter((n): n is string => n !== null))];
}
