// App lifecycle and wiring (plan.md). Electron runs through XWayland in this release (research R2).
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
import { cardHover, createOverlayWindow, hideOverlay, pinOverlay, showOverlay, unpinOverlay } from './window.js';

if (process.platform === 'linux') app.commandLine.appendSwitch('ozone-platform', 'x11');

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

  const settings = createSettings({ dir: userData, secretStore: electronSecretStore, env: process.env });
  const logger = createLogger({ sink: line => fs.appendFileSync(logFile, `${line}\n`), secrets: () => [settings.apiKey()] });
  const core = createWikiCore();
  const prompt = loadPrompt(path.join(appRoot, 'dist/prompts/system.v1.txt'));

  const scriptedFile = process.env.GC_SCRIPTED_MODEL;
  const scripted = scriptedFile ? scriptedProvider(path.resolve(scriptedFile)) : undefined;
  let hotkeyError: string | null = null;

  const controller = createController({
    settings, core, prompt, logger,
    providerFor: key => scripted ?? createOllamaCloudProvider(key),
    scripted: scripted !== undefined,
    hotkeyError: () => hotkeyError,
  });

  const win: BrowserWindow = createOverlayWindow(appRoot);
  registerIpc(ipcMain, {
    appState: () => controller.appState(),
    saveKey: key => controller.saveKey(key),
    acceptDisclosure: () => controller.acceptDisclosure(),
    ask: (id, q) => controller.ask(id, q),
    cancel: id => controller.cancel(id),
    hide: () => hideOverlay(win),
    pin: () => pinOverlay(win),
    unpin: () => unpinOverlay(win),
    cardHover: inside => cardHover(win, inside),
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
main().catch((err: unknown) => {
  console.error(err);
  app.quit();
});
