// Spike S1 (research R2): throwaway overlay check. Run over DST in borderless mode:
//   pnpm exec electron --ozone-platform=x11 spikes/overlay-window.cjs
// Check: 1) the hotkey fires while the game has focus, 2) the overlay draws above the game,
// 3) the game receives clicks outside the red box, 4) Esc returns focus to the game.
const { app, BrowserWindow, globalShortcut, screen } = require('electron');

app.whenReady().then(() => {
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const win = new BrowserWindow({
    width, height, x: 0, y: 0, frame: false, transparent: true, alwaysOnTop: true,
    skipTaskbar: true, resizable: false, show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver');
  win.loadURL('data:text/html,' + encodeURIComponent(`
    <body style="margin:0;background:transparent">
      <div id="box" style="position:absolute;left:40px;top:40px;width:300px;height:200px;
        background:rgba(200,0,0,.8);color:#fff;font:16px sans-serif;padding:8px">
        S1 test box. Esc hides.</div>
      <script>
        document.addEventListener('keydown', e => { if (e.key === 'Escape') window.close(); });
      </script>
    </body>`));

  // Click-through everywhere except the test box (main polls the cursor; the spike has no preload).
  const box = { x: 40, y: 40, width: 300, height: 200 };
  setInterval(() => {
    if (!win.isVisible()) return;
    const p = screen.getCursorScreenPoint();
    const b = win.getBounds();
    const inside = p.x >= b.x + box.x && p.x <= b.x + box.x + box.width
      && p.y >= b.y + box.y && p.y <= b.y + box.y + box.height;
    win.setIgnoreMouseEvents(!inside, { forward: true });
  }, 50);

  win.on('close', (e) => {
    e.preventDefault();
    win.blur();
    win.hide();
    console.log('hidden');
  });

  const ok = globalShortcut.register('CommandOrControl+Shift+Space', () => {
    console.log('hotkey fired');
    if (win.isVisible()) {
      win.hide();
    }
    else {
      win.show();
      win.focus();
    }
  });
  console.log(`hotkey registered: ${ok}`);
});

app.on('will-quit', () => globalShortcut.unregisterAll());
