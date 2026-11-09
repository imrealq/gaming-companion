// Research R2: frameless, transparent, always-on-top overlay, click-through while hidden or pinned.
import path from 'node:path';
import { BrowserWindow, screen } from 'electron';
import type { Rect } from '../shared/ipc-types.js';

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

const PIN_POLL_MS = 50;
let pinTimer: ReturnType<typeof setInterval> | undefined;

function stopPinTracking(): void {
  clearInterval(pinTimer);
  pinTimer = undefined;
}

/** Whether a screen point lies on the card, given the window position and the card rect inside it. */
export function isOnCard(point: { x: number; y: number }, windowPos: { x: number; y: number }, card: Rect): boolean {
  const x = point.x - windowPos.x;
  const y = point.y - windowPos.y;
  return x >= card.x && x < card.x + card.width && y >= card.y && y < card.y + card.height;
}

export function showOverlay(win: BrowserWindow): void {
  stopPinTracking();
  win.setIgnoreMouseEvents(false);
  win.show();
  win.focus();
  win.webContents.send('overlay:shown');
}

export function hideOverlay(win: BrowserWindow): void {
  stopPinTracking();
  win.blur();
  win.hide();
  win.setIgnoreMouseEvents(true, { forward: true });
}

/** The window stays visible; only the card takes input, everything else goes to the game (FR-003).
 *  Main polls the cursor against the card rect, as spike S1 did: `forward: true` only works on
 *  macOS and Windows, so on Linux the renderer never sees the pointer enter the card. */
export function pinOverlay(win: BrowserWindow, card: Rect): void {
  stopPinTracking();
  let onCard = false;
  win.setIgnoreMouseEvents(true, { forward: true });
  win.blur();
  pinTimer = setInterval(() => {
    const now = isOnCard(screen.getCursorScreenPoint(), win.getBounds(), card);
    if (now === onCard) return;
    onCard = now;
    win.setIgnoreMouseEvents(!now, { forward: true });
  }, PIN_POLL_MS);
}

export function unpinOverlay(win: BrowserWindow): void {
  stopPinTracking();
  win.setIgnoreMouseEvents(false);
  win.focus();
}
