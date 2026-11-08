import { AIMessage } from '@langchain/core/messages';

let id = 0;

export function call(name: string, args: Record<string, unknown>): AIMessage {
  return new AIMessage({ content: '', tool_calls: [{ id: `call-${++id}`, name, args, type: 'tool_call' }] });
}

export const search = (query: string) => call('search_wiki', { query });
export const page = (title: string) => call('get_page', { title });
export const emit = (card: unknown) => call('emit_card', { card });

export const craftCard = {
  type: 'craft', item: 'Rope', station: 'Science Machine',
  directIngredients: [{ name: 'Cut Grass', qty: 3 }],
  rawMaterials: [{ name: 'Cut Grass', qty: 3, source: 'Grass Tuft' }],
  steps: ['Hái 3 Cut Grass', 'Chế tạo Rope ở Science Machine'],
};
export const mobCard = {
  type: 'mob', name: 'Deerclops', health: null, damage: '75 (player) / 150 (mobs)',
  tactics: ['Kite it'], drops: ['Deerclops Eyeball', 'Meat'],
};
export const genericCard = { type: 'generic', title: 'Winter', points: ['Stay warm'], notFound: false };
export const notFoundCard = { type: 'generic', title: 'Not on the wiki', points: ['The wiki has no answer.'], notFound: true };
