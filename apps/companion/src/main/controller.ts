// Main-process logic behind the IPC channels. No Electron imports, so tests can drive it.
import { WikiCoreError, type WikiCore } from '@gaming-companion/core';
import { cardPictures, createAskService, type AskService } from '../answer/ask-service.js';
import type { Logger } from '../log.js';
import { GAMES } from '../shared/games.js';
import type { ModelProvider } from '../model/provider.js';
import type { AppState, AskResult, HistoryItem, HistoryOpenResult, KeyState } from '../shared/ipc-types.js';
import type { History } from './history.js';
import type { Settings } from './settings.js';

export const SYNC_COMMAND = 'pnpm sync';
const KEY_CHECK_TIMEOUT_MS = 15_000;

export interface ControllerDeps {
  settings: Settings;
  core: Pick<WikiCore, 'retriever' | 'pages' | 'pictures'>;
  /** Spec 007: answered questions, kept across restarts. */
  history: History;
  prompt: { text: string };
  logger: Logger;
  /** Builds the provider for a key. The GC_SCRIPTED_MODEL dev switch ignores the key. */
  providerFor(apiKey: string): ModelProvider;
  /** Set when the dev switch is on: questions work without a key. */
  scripted?: boolean;
  hotkeyError(): string | null;
  /** The app version (`app.getVersion()`). */
  version: string;
}

export function createController(deps: ControllerDeps) {
  const { settings, core, history, prompt, logger } = deps;
  let keyState: KeyState = deps.scripted || settings.apiKey() ? 'valid' : 'missing';
  let service: AskService | undefined;

  const buildService = () => {
    const key = settings.apiKey();
    service = keyState === 'valid' && (key || deps.scripted)
      ? createAskService({ provider: deps.providerFor(key ?? ''), answerModel: settings.answerModel(), core, prompt, logger })
      : undefined;
  };
  buildService();

  const hasWikiData = async (): Promise<boolean> => {
    try {
      await core.pages.getPage('Wilson');
      return true;
    }
    catch (err) {
      return !(err instanceof WikiCoreError) || err.code === 'invalid_query';
    }
  };

  return {
    keyState: () => keyState,

    async appState(): Promise<AppState> {
      const pub = settings.publicState();
      return {
        keyState,
        hasWikiData: await hasWikiData(),
        syncCommand: SYNC_COMMAND,
        hotkey: pub.hotkey,
        hotkeyError: deps.hotkeyError(),
        disclosureAccepted: pub.disclosureAccepted,
        version: deps.version,
        game: settings.game(),
        games: [...GAMES],
      };
    },

    async saveKey(apiKey: string): Promise<{ keyState: KeyState; message: string | null }> {
      const key = apiKey.trim();
      if (!key) return { keyState, message: 'Enter an API key.' };
      // Check first: a rejected key must not replace a working one that is already stored.
      const checked = await deps.providerFor(key).checkKey(settings.answerModel(), AbortSignal.timeout(KEY_CHECK_TIMEOUT_MS));
      if (checked !== 'valid') logger.info(`key check: ${checked}`);
      if (checked === 'valid' || checked === 'no_credit') {
        const saved = await settings.saveKey(key);
        if (!saved.ok) return { keyState: saved.keyState, message: null };
      }
      keyState = checked;
      buildService();
      return { keyState, message: null };
    },

    acceptDisclosure: (game: string) => settings.acceptDisclosure(game),

    async ask(requestId: string, question: string): Promise<AskResult> {
      if (!service) {
        return { status: 'error', requestId, kind: 'auth', message: 'Set up an Ollama Cloud API key first.', retryable: false };
      }
      const result = await service.ask(requestId, question);
      // Spec 007 FR-007: only answers are recorded; errors and stale requests are not.
      if (result.status === 'ok') {
        history.record(settings.game().id, { question, card: result.card, followUps: result.followUps, answeredAt: new Date().toISOString() });
      }
      return result;
    },

    listHistory: (): HistoryItem[] => history.list(settings.game().id),

    clearHistory: (): void => history.clear(settings.game().id),

    /** Spec 007 FR-005: the saved card with pictures from the current wiki data, and no model call. */
    async openHistory(question: string): Promise<HistoryOpenResult> {
      const entry = history.get(settings.game().id, question);
      if (!entry) return { status: 'missing' };
      return { status: 'ok', ...entry, pictures: await cardPictures(core, entry.card, logger) };
    },

    cancel: (requestId: string) => service?.cancel(requestId),
  };
}
