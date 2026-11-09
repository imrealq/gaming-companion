import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ActionCard } from '../src/answer/card-schema.js';
import { createLogger } from '../src/log.js';
import { createHistory } from '../src/main/history.js';
import { craftCard, genericCard } from './helpers/turns.js';

let dir: string;
const file = () => path.join(dir, 'history.json');
const logger = createLogger({ sink: () => undefined });
const open = () => createHistory({ dir, logger });
const entry = (question: string, card: ActionCard = craftCard as ActionCard, answeredAt = '2026-11-09T10:00:00.000Z') =>
  ({ question, card, followUps: ['next?'], answeredAt });

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-history-'));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('createHistory (007)', () => {
  it('records an entry and reads it back after a restart (SC-005), mode 0600', () => {
    open().record('dst', entry('chế tạo spear'));
    expect(open().list('dst')).toEqual([{ question: 'chế tạo spear', answeredAt: '2026-11-09T10:00:00.000Z' }]);
    expect(fs.statSync(file()).mode & 0o777).toBe(0o600);
    expect(JSON.parse(fs.readFileSync(file(), 'utf8'))).toMatchObject({ version: 1, games: { dst: [{ question: 'chế tạo spear' }] } });
    expect(fs.existsSync(`${file()}.tmp`)).toBe(false);
  });

  it('keeps the 10 newest, newest first (FR-002)', () => {
    const h = open();
    for (let i = 1; i <= 11; i++) h.record('dst', entry(`q${i}`));
    expect(h.list('dst').map(e => e.question)).toEqual(['q11', 'q10', 'q9', 'q8', 'q7', 'q6', 'q5', 'q4', 'q3', 'q2']);
  });

  it('a repeated question replaces its older entry (FR-006)', () => {
    const h = open();
    h.record('dst', entry('chế tạo spear'));
    h.record('dst', entry('other'));
    h.record('dst', entry(' Chế  Tạo Spear ', genericCard as ActionCard, '2026-11-09T11:00:00.000Z'));
    expect(h.list('dst').map(e => e.question)).toEqual(['Chế  Tạo Spear', 'other']);
    expect(h.get('dst', 'CHẾ TẠO SPEAR')).toMatchObject({ card: genericCard, answeredAt: '2026-11-09T11:00:00.000Z' });
    expect(h.get('dst', 'unknown')).toBeUndefined();
  });

  it.each([['broken JSON', '{'], ['an unknown version', JSON.stringify({ version: 2, games: { dst: [entry('q')] } })]])(
    'starts empty on %s (SC-004)', (_name, content) => {
      fs.writeFileSync(file(), content);
      expect(open().list('dst')).toEqual([]);
    },
  );

  it('starts empty with no file', () => {
    expect(open().list('dst')).toEqual([]);
  });

  it('drops entries whose card fails the schema', () => {
    fs.writeFileSync(file(), JSON.stringify({ version: 1, games: { dst: [entry('good'), { ...entry('bad'), card: { type: 'nope' } }] } }));
    expect(open().list('dst').map(e => e.question)).toEqual(['good']);
  });

  it('clear empties only that game, and stays cleared after a restart (FR-011)', () => {
    const h = open();
    h.record('dst', entry('d1'));
    h.record('other', entry('o1'));
    h.clear('dst');
    expect(h.list('dst')).toEqual([]);
    expect(open().list('dst')).toEqual([]);
    expect(open().list('other')).toHaveLength(1);
  });

  it('keeps each game separate, with its own cap (US3)', () => {
    const h = open();
    for (let i = 1; i <= 10; i++) h.record('dst', entry(`d${i}`));
    h.record('other', entry('o1'));
    expect(h.list('dst')).toHaveLength(10);
    expect(h.list('other').map(e => e.question)).toEqual(['o1']);
    expect(h.get('other', 'd1')).toBeUndefined();
  });
});
