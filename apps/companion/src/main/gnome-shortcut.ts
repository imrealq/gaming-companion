// Under GNOME Wayland the app runs through XWayland, and an X11 key grab only fires while an X11
// window has focus. A GNOME custom shortcut fires whatever has focus: it starts the AppImage again
// with --toggle, and the running copy gets the toggle through 'second-instance'.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const LIST_SCHEMA = 'org.gnome.settings-daemon.plugins.media-keys';
const ENTRY_SCHEMA = `${LIST_SCHEMA}.custom-keybinding`;
const ENTRY_PATH = '/org/gnome/settings-daemon/plugins/media-keys/custom-keybindings/gaming-companion/';

export type Gsettings = (args: string[]) => Promise<string>;

const MODIFIERS: Record<string, string> = {
  commandorcontrol: '<Control>', cmdorctrl: '<Control>', control: '<Control>', ctrl: '<Control>',
  shift: '<Shift>', alt: '<Alt>', super: '<Super>', meta: '<Super>',
};

/** 'CommandOrControl+Shift+Space' -> '<Control><Shift>space' */
export function toGnomeBinding(accelerator: string): string {
  const parts = accelerator.split('+');
  const key = parts.pop() ?? '';
  const mods = parts.map(p => MODIFIERS[p.toLowerCase()] ?? `<${p}>`).join('');
  return mods + (key.length === 1 || key === 'Space' ? key.toLowerCase() : key);
}

/** gsettings parses each value as a GVariant, so a string with quotes in it needs a string literal. */
function gvariantString(value: string): string {
  return `"${value.replace(/[\\"]/g, '\\$&')}"`;
}

/** Adds or updates the app's GNOME custom shortcut so it runs `command`. */
export async function registerGnomeShortcut(accelerator: string, command: string, gsettings: Gsettings): Promise<void> {
  const list = [...(await gsettings(['get', LIST_SCHEMA, 'custom-keybindings'])).matchAll(/'([^']*)'/g)].map(m => m[1]);
  if (!list.includes(ENTRY_PATH)) {
    const next = [...list, ENTRY_PATH].map(p => `'${p}'`).join(', ');
    await gsettings(['set', LIST_SCHEMA, 'custom-keybindings', `[${next}]`]);
  }
  const entry = `${ENTRY_SCHEMA}:${ENTRY_PATH}`;
  await gsettings(['set', entry, 'name', gvariantString('Gaming Companion')]);
  await gsettings(['set', entry, 'command', gvariantString(command)]);
  await gsettings(['set', entry, 'binding', gvariantString(toGnomeBinding(accelerator))]);
}

export const execGsettings: Gsettings = async args => (await promisify(execFile)('gsettings', args)).stdout;
