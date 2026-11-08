// Research R2: a false return from register() means another app holds the accelerator.
import type { GlobalShortcut } from 'electron';

export type ShortcutApi = Pick<GlobalShortcut, 'register' | 'unregister'>;

export type HotkeyResult = { ok: true; unregister(): void } | { ok: false; message: string };

export function registerToggleHotkey(accelerator: string, onToggle: () => void, shortcut: ShortcutApi): HotkeyResult {
  let registered: boolean;
  try {
    registered = shortcut.register(accelerator, onToggle);
  }
  catch {
    registered = false;
  }
  if (!registered) {
    return {
      ok: false,
      message: `The hotkey ${accelerator} could not be registered (it may be in use by another app). `
        + 'Change "hotkey" in settings.json and restart the app.',
    };
  }
  return { ok: true, unregister: () => shortcut.unregister(accelerator) };
}
