import { describe, expect, it, vi } from 'vitest';
import { registerToggleHotkey, type ShortcutApi } from '../src/main/hotkey.js';

function fakeShortcut(registers = true) {
  const handlers = new Map<string, () => void>();
  const api: ShortcutApi = {
    register: (accelerator, cb) => {
      if (!registers) return false;
      handlers.set(accelerator, cb);
      return true;
    },
    unregister: (accelerator) => {
      handlers.delete(accelerator);
    },
  };
  return { api, handlers };
}

describe('registerToggleHotkey', () => {
  it('registers and calls onToggle on trigger', () => {
    const { api, handlers } = fakeShortcut();
    const onToggle = vi.fn();
    const result = registerToggleHotkey('CommandOrControl+Shift+Space', onToggle, api);
    expect(result.ok).toBe(true);
    handlers.get('CommandOrControl+Shift+Space')!();
    expect(onToggle).toHaveBeenCalledOnce();
    if (result.ok) result.unregister();
    expect(handlers.size).toBe(0);
  });

  it('reports a taken accelerator and how to change it', () => {
    const result = registerToggleHotkey('CommandOrControl+Shift+Space', vi.fn(), fakeShortcut(false).api);
    expect(result).toEqual({ ok: false, message: expect.stringContaining('CommandOrControl+Shift+Space') as string });
    expect(!result.ok && result.message).toMatch(/hotkey.*settings\.json/);
  });

  it('reports an accelerator that does not parse', () => {
    const api: ShortcutApi = {
      register: () => {
        throw new Error('conversion failure');
      },
      unregister: () => undefined,
    };
    expect(registerToggleHotkey('Nope+', vi.fn(), api).ok).toBe(false);
  });
});
