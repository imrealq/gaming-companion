import { describe, expect, it } from 'vitest';
import { registerGnomeShortcut, toGnomeBinding, type Gsettings } from '../src/main/gnome-shortcut.js';

const PATH = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/gaming-companion/';
const ENTRY = `org.gnome.settings-daemon.plugins.media-keys.custom-keybinding:${PATH}`;

function fakeGsettings(list: string) {
  const calls: string[][] = [];
  const run: Gsettings = (args) => {
    calls.push(args);
    return Promise.resolve(args[0] === 'get' ? `${list}\n` : '');
  };
  return { run, calls };
}

describe('toGnomeBinding', () => {
  it('converts Electron accelerators', () => {
    expect(toGnomeBinding('CommandOrControl+Shift+Space')).toBe('<Control><Shift>space');
    expect(toGnomeBinding('Alt+K')).toBe('<Alt>k');
    expect(toGnomeBinding('Super+F1')).toBe('<Super>F1');
  });
});

describe('registerGnomeShortcut', () => {
  it('adds its entry to an empty list and sets the command and binding', async () => {
    const g = fakeGsettings('@as []');
    await registerGnomeShortcut('CommandOrControl+Shift+Space', '\'/a/App.AppImage\' --toggle', g.run);
    expect(g.calls).toContainEqual(['set', 'org.gnome.settings-daemon.plugins.media-keys', 'custom-keybindings', `['${PATH}']`]);
    expect(g.calls).toContainEqual(['set', ENTRY, 'command', '"\'/a/App.AppImage\' --toggle"']);
    expect(g.calls).toContainEqual(['set', ENTRY, 'binding', '"<Control><Shift>space"']);
  });

  it('keeps other shortcuts and does not add its entry twice', async () => {
    const other = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/custom0/';
    const g = fakeGsettings(`['${other}']`);
    await registerGnomeShortcut('Ctrl+K', 'x', g.run);
    expect(g.calls).toContainEqual(['set', 'org.gnome.settings-daemon.plugins.media-keys', 'custom-keybindings', `['${other}', '${PATH}']`]);

    const again = fakeGsettings(`['${other}', '${PATH}']`);
    await registerGnomeShortcut('Ctrl+K', 'x', again.run);
    expect(again.calls.some(c => c[2] === 'custom-keybindings' && c[0] === 'set')).toBe(false);
  });
});
