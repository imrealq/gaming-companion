import { FakeListChatModel } from '@langchain/core/utils/testing';
import { describe, expect, it } from 'vitest';
import { createGroundednessJudge, parseVerdict } from '../../eval/judge.js';

describe('parseVerdict', () => {
  it('reads plain, fenced and Markdown-wrapped JSON', () => {
    expect(parseVerdict('{"reasoning": "ok", "score": true}')).toEqual({ grounded: true, reason: 'ok' });
    expect(parseVerdict('```json\n{"reasoning": "no", "score": false}\n```')).toEqual({ grounded: false, reason: 'no' });
    expect(parseVerdict('**Overall assessment:** fine.\n\n{"reasoning": "all claims supported", "score": true}'))
      .toEqual({ grounded: true, reason: 'all claims supported' });
  });

  it('falls back to the fields when the JSON is broken', () => {
    expect(parseVerdict('{"reasoning": "has "quotes" inside", "score": false,}')).toEqual({ grounded: false, reason: 'has ' });
    expect(parseVerdict('"score": TRUE')).toEqual({ grounded: true, reason: '' });
  });

  it('returns null without a score', () => {
    expect(parseVerdict('**Grounded / Supported claims**\n- Spear needs Rope')).toBeNull();
    expect(parseVerdict('{"reasoning": "x", "score": "yes"}')).toBeNull();
  });
});

describe('createGroundednessJudge', () => {
  it('fills the openevals prompt and parses the reply', async () => {
    const model = new FakeListChatModel({ responses: ['**Overall:** good\n{"reasoning": "supported", "score": true}'] });
    const judge = createGroundednessJudge(model);
    expect(await judge({ context: 'CTX', outputs: 'OUT' })).toEqual({ grounded: true, reason: 'supported' });
  });

  it('retries once, then counts an unparseable reply as not grounded', async () => {
    const retried = createGroundednessJudge(new FakeListChatModel({ responses: ['**Grounded / Supported claims**', '{"reasoning": "r", "score": true}'] }));
    expect(await retried({ context: 'c', outputs: 'o' })).toEqual({ grounded: true, reason: 'r' });

    const broken = createGroundednessJudge(new FakeListChatModel({ responses: ['no json', 'still no json'] }));
    expect(await broken({ context: 'c', outputs: 'o' })).toEqual({ grounded: false, reason: 'judge reply could not be parsed: still no json' });
  });
});
