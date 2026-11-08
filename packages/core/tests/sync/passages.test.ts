import { describe, expect, it } from 'vitest';
import { embeddingText, splitPassages } from '../../src/sync/passages.js';

describe('splitPassages', () => {
  it('splits on headings into section paths, with "" for the lead', async () => {
    const passages = await splitPassages([
      'Lead text.',
      '== Usage ==',
      'Usage text.',
      '=== Crafting ===',
      'Crafting text.',
      '== Trivia ==',
      'Trivia text.',
      '== Empty ==',
    ].join('\n'));
    expect(passages.map(p => [p.section, p.text])).toEqual([
      ['', 'Lead text.'],
      ['Usage', 'Usage text.'],
      ['Usage > Crafting', 'Crafting text.'],
      ['Trivia', 'Trivia text.'],
    ]);
  });

  it('splits long sections to at most 1,200 characters with overlap', async () => {
    const words = Array.from({ length: 600 }, (_, i) => `word${i}`).join(' ');
    const passages = await splitPassages(`== Body ==\n${words}`);
    expect(passages.length).toBeGreaterThan(3);
    for (const p of passages) {
      expect(p.text.length).toBeLessThanOrEqual(1200);
      expect(p.section).toBe('Body');
    }
    const [first, second] = passages;
    const tail = first!.text.slice(-60).split(' ').slice(1).join(' ');
    expect(second!.text).toContain(tail);
  });

  it('labels embedding text with the page title and section path', () => {
    expect(embeddingText('Boards', 'Usage > Crafting', 'Text.')).toBe('Boards > Usage > Crafting\n\nText.');
    expect(embeddingText('Boards', '', 'Lead.')).toBe('Boards\n\nLead.');
  });

  it('is stable: the same input gives the same passages in the same order', async () => {
    const text = `Lead\n== A ==\n${'alpha beta '.repeat(300)}\n== B ==\nb`;
    expect(await splitPassages(text)).toEqual(await splitPassages(text));
  });
});
