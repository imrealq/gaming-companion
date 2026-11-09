// Spec 006 contracts/ipc.md, "Names that get a picture". The app never scans prose on its own: in
// steps, tactics and points only names the model marked as `[[Name]]` count (FR-016).
import type { ActionCard } from './card-schema.js';

const MARK = /\[\[([^[\]|]{1,80})\]\]/g;

/** Marked names in a prose line, trimmed, once each, in order. */
export function proseNames(text: string): string[] {
  const names = [...text.matchAll(MARK)].map(m => m[1]!.trim()).filter(Boolean);
  return [...new Set(names)];
}

/** The line as the player sees it: marks replaced by their names. */
export function stripMarks(text: string): string {
  return text.replace(MARK, (whole, name: string) => name.trim() || whole);
}

export function cardNames(card: ActionCard): string[] {
  const names: (string | null)[] = [];
  switch (card.type) {
    case 'craft':
      names.push(card.item, card.station, ...card.directIngredients.map(i => i.name));
      for (const m of card.rawMaterials) names.push(m.name, m.source);
      names.push(...card.steps.flatMap(proseNames));
      break;
    case 'mob':
      names.push(card.name, ...card.drops, ...card.tactics.flatMap(proseNames));
      break;
    case 'generic':
      if (!card.notFound) names.push(card.title, ...card.points.flatMap(proseNames));
      break;
  }
  return [...new Set(names.filter((n): n is string => n !== null))];
}
