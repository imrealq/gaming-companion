// Research R2: frameless, transparent, always-on-top overlay, click-through while hidden or pinned.
import path from 'node:path';
import { BrowserWindow, screen } from 'electron';

export function createOverlayWindow(appRoot: string): BrowserWindow {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width,
    height,
    x: 0,
    y: 0,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: path.join(appRoot, 'dist/preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true, { forward: true });
  void win.loadFile(path.join(appRoot, 'dist/index.html'));
  return win;
}

let pinned = false;

export function showOverlay(win: BrowserWindow): void {
  pinned = false;
  win.setIgnoreMouseEvents(false);
  win.show();
  win.focus();
  win.webContents.send('overlay:shown');
}

export function hideOverlay(win: BrowserWindow): void {
  pinned = false;
  win.blur();
  win.hide();
  win.setIgnoreMouseEvents(true, { forward: true });
}

/** The window stays visible; only the card takes input, everything else goes to the game (FR-003).
 *  The card's rect comes over IPC, but hover events from the renderer decide click-through. */
export function pinOverlay(win: BrowserWindow): void {
  pinned = true;
  win.setIgnoreMouseEvents(true, { forward: true });
  win.blur();
}

export function unpinOverlay(win: BrowserWindow): void {
  pinned = false;
  win.setIgnoreMouseEvents(false);
  win.focus();
}

/** While pinned, the renderer reports when the pointer enters or leaves the card. */
export function cardHover(win: BrowserWindow, inside: boolean): void {
  if (pinned) win.setIgnoreMouseEvents(!inside, { forward: true });
}
