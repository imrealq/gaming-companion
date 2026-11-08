import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseCard } from '../src/answer/card-schema.js';
import { turnsFromJson } from '../src/model/scripted.js';

describe('turnsFromJson', () => {
  it('reads the dev-switch fixture into AIMessages with tool calls', () => {
    const turns = turnsFromJson(JSON.parse(fs.readFileSync('tests/fixtures/scripted-craft.json', 'utf8')));
    expect(turns.map(t => t.tool_calls?.[0]?.name)).toEqual(['search_wiki', 'get_page', 'emit_card']);
    expect(parseCard((turns[2]!.tool_calls![0]!.args as { card: unknown }).card).ok).toBe(true);
  });

  it('accepts plain-text turns', () => {
    expect(turnsFromJson([{ content: 'hi' }])[0]!.content).toBe('hi');
  });
});
