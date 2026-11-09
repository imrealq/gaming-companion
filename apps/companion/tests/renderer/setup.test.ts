import { describe, expect, it, vi } from 'vitest';
import { renderSetup } from '../../src/renderer/setup.js';
import type { KeyState } from '../../src/shared/ipc-types.js';

const games = { game: 'dst', games: [{ id: 'dst', name: 'Don\'t Starve Together' }] };
const actions = () => ({ save: vi.fn(), accept: vi.fn(), retry: vi.fn(), replace: vi.fn() });
const text = (el: HTMLElement) => el.textContent ?? '';

describe('renderSetup', () => {
  it('shows the disclosure, a password input and a save button when the key is missing', () => {
    const a = actions();
    const el = renderSetup({ keyState: 'missing', message: null, ...games }, a);
    expect(text(el)).toMatch(/questions and wiki excerpts are sent to Ollama Cloud/i);
    const input = el.querySelector('input')!;
    expect(input.type).toBe('password');
    input.value = 'sk-new';
    el.querySelector<HTMLButtonElement>('[data-action="save"]')!.click();
    expect(a.save).toHaveBeenCalledWith('sk-new', 'dst');
  });

  it('ignores an empty key', () => {
    const a = actions();
    renderSetup({ keyState: 'missing', message: null, ...games }, a).querySelector<HTMLButtonElement>('[data-action="save"]')!.click();
    expect(a.save).not.toHaveBeenCalled();
  });

  it('shows checking while saving', () => {
    const el = renderSetup({ keyState: 'checking', message: null, ...games }, actions());
    expect(text(el).toLowerCase()).toContain('checking');
    expect(el.querySelector<HTMLButtonElement>('[data-action="save"]')!.disabled).toBe(true);
  });

  it('shows a distinct message for each failure, with retry and replace where they help', () => {
    const states: KeyState[] = ['invalid', 'no_credit', 'unreachable', 'no_keyring'];
    const messages = states.map((keyState) => {
      const a = actions();
      const el = renderSetup({ keyState, message: null, ...games }, a);
      const retry = el.querySelector<HTMLButtonElement>('[data-action="retry"]');
      const replace = el.querySelector<HTMLButtonElement>('[data-action="replace"]');
      if (keyState === 'no_keyring') {
        expect(retry).toBeNull();
        expect(text(el)).toContain('OLLAMA_API_KEY');
      }
      else {
        retry!.click();
        replace!.click();
        expect(a.retry).toHaveBeenCalled();
        expect(a.replace).toHaveBeenCalled();
      }
      return el.querySelector('.status')!.textContent;
    });
    expect(new Set(messages).size).toBe(states.length);
  });

  it('only asks to accept the disclosure when the key is already valid', () => {
    const a = actions();
    const el = renderSetup({ keyState: 'valid', message: null, ...games }, a);
    expect(el.querySelector('input')).toBeNull();
    expect(text(el)).toMatch(/sent to Ollama Cloud/);
    el.querySelector<HTMLButtonElement>('[data-action="accept"]')!.click();
    expect(a.accept).toHaveBeenCalledWith('dst');
  });

  it('shows the game list with DST selected, before the key field or Continue', () => {
    for (const keyState of ['missing', 'valid'] as const) {
      const el = renderSetup({ keyState, message: null, ...games }, actions());
      const select = el.querySelector('select')!;
      expect([...select.options].map(o => [o.value, o.textContent])).toEqual([['dst', 'Don\'t Starve Together']]);
      expect(select.value).toBe('dst');
      const next = el.querySelector(keyState === 'valid' ? '[data-action="accept"]' : 'input')!;
      expect(select.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
  });

  it('disables the game list while checking', () => {
    expect(renderSetup({ keyState: 'checking', message: null, ...games }, actions()).querySelector('select')!.disabled).toBe(true);
  });

  it('prefers the message from main', () => {
    const el = renderSetup({ keyState: 'invalid', message: 'From main.', ...games }, actions());
    expect(el.querySelector('.status')!.textContent).toBe('From main.');
  });
});
