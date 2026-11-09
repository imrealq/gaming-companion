// App lifecycle and wiring (plan.md). Electron runs through XWayland in this release (research R2).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createWikiCore } from '@gaming-companion/core';
import { app, BrowserWindow, globalShortcut, ipcMain } from 'electron';
import { loadPrompt } from '../answer/prompt.js';
import { createLogger } from '../log.js';
import { createOllamaCloudProvider } from '../model/ollama-cloud.js';
import { createScriptedProvider, turnsFromJson } from '../model/scripted.js';
import type { ModelProvider } from '../model/provider.js';
import { createController } from './controller.js';
import { registerToggleHotkey } from './hotkey.js';
import { registerIpc } from './ipc.js';
import { electronSecretStore } from './secret-store.js';
import { createSettings } from './settings.js';
import { createOverlayWindow, hideOverlay, pinOverlay, showOverlay, unpinOverlay } from './window.js';

// Chromium picks the ozone platform before this code runs, so appendSwitch is too late (the AppImage
// came up on Wayland). Relaunch once with the flag; inside an AppImage, relaunch the AppImage itself.
// Electron always sets this switch to the platform it picked, so check the value, not hasSwitch.
const needsX11Relaunch = process.platform === 'linux' && app.commandLine.getSwitchValue('ozone-platform') !== 'x11';
if (needsX11Relaunch) {
  // The child outlives this process, so it must not write to the terminal it was started from.
  spawn(process.env.APPIMAGE ?? process.execPath, [...process.argv.slice(1), '--ozone-platform=x11'], { detached: true, stdio: 'ignore' }).unref();
  app.exit(0);
}

// One instance per user: a second launch would lose the hotkey to the first. A launch of the same
// version shows the running overlay and exits. A launch of another version asks the running one to
// quit and takes the lock once it is free, so a new build replaces the old one.
type LockData = { version: string; retry: boolean };
const LOCK_RETRIES = 12;
const LOCK_RETRY_MS = 250;

async function takeInstanceLock(): Promise<boolean> {
  const version = app.getVersion();
  if (app.requestSingleInstanceLock({ version, retry: false } satisfies LockData)) return true;
  for (let i = 0; i < LOCK_RETRIES; i++) {
    await new Promise(resolve => setTimeout(resolve, LOCK_RETRY_MS));
    if (app.requestSingleInstanceLock({ version, retry: true } satisfies LockData)) return true;
  }
  return false;
}

/** GC_SCRIPTED_MODEL=<turns.json>: a fresh copy of the script answers every question (spec US1 test). */
function scriptedProvider(file: string): ModelProvider {
  const turns = turnsFromJson(JSON.parse(fs.readFileSync(file, 'utf8')));
  return { chatModel: model => createScriptedProvider(turns).chatModel(model), checkKey: () => Promise.resolve('valid') };
}

async function main(): Promise<void> {
  await app.whenReady();
  const appRoot = app.getAppPath();
  const userData = app.getPath('userData');
  const logFile = path.join(userData, 'logs', 'companion.log');
  fs.mkdirSync(path.dirname(logFile), { recursive: true });

  const settings = await createSettings({ dir: userData, secretStore: electronSecretStore, env: process.env });
  const logger = createLogger({ sink: line => fs.appendFileSync(logFile, `${line}\n`), secrets: () => [settings.apiKey()] });
  logger.info('started', `v${app.getVersion()}`);
  const core = createWikiCore();
  const prompt = loadPrompt(path.join(appRoot, 'dist/prompts/system.v2.txt'));

  const scriptedFile = process.env.GC_SCRIPTED_MODEL;
  const scripted = scriptedFile ? scriptedProvider(path.resolve(scriptedFile)) : undefined;
  let hotkeyError: string | null = null;

  const controller = createController({
    settings, core, prompt, logger,
    providerFor: key => scripted ?? createOllamaCloudProvider(key),
    scripted: scripted !== undefined,
    hotkeyError: () => hotkeyError,
    version: app.getVersion(),
  });

  const win: BrowserWindow = createOverlayWindow(appRoot);
  registerIpc(ipcMain, {
    appState: () => controller.appState(),
    saveKey: key => controller.saveKey(key),
    acceptDisclosure: game => controller.acceptDisclosure(game),
    ask: (id, q) => controller.ask(id, q),
    cancel: id => controller.cancel(id),
    hide: () => hideOverlay(win),
    pin: rect => pinOverlay(win, rect),
    unpin: () => unpinOverlay(win),
  });

  app.on('second-instance', (_event, _argv, _cwd, data) => {
    const other = data as Partial<LockData> | null;
    // Each retry of a launch that is waiting for this instance to quit fires the event again.
    if (other?.retry) return;
    if (other?.version && other.version !== app.getVersion()) {
      logger.info('quitting for', `v${other.version}`);
      app.quit();
    }
    else {
      showOverlay(win);
    }
  });

  const hotkey = registerToggleHotkey(settings.hotkey(), () => {
    if (win.isVisible()) win.webContents.send('overlay:toggleHide');
    else showOverlay(win);
  }, globalShortcut);
  if (!hotkey.ok) {
    hotkeyError = hotkey.message;
    logger.error('hotkey registration failed', settings.hotkey());
  }

  // While the key is missing, or the hotkey failed, the overlay opens shown at startup.
  win.webContents.once('did-finish-load', () => {
    if (controller.keyState() !== 'valid' || !settings.publicState().disclosureAccepted || hotkeyError) showOverlay(win);
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
    core.close();
  });
}

app.on('window-all-closed', () => app.quit());
if (!needsX11Relaunch) {
  takeInstanceLock()
    .then(async (locked) => {
      if (locked) await main();
      else app.exit(0);
    })
    .catch((err: unknown) => {
      console.error(err);
      app.quit();
    });
}
