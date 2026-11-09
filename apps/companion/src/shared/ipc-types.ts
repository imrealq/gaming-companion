// contracts/ipc.md. The API key never crosses this boundary except inside saveKey.
import type { ActionCard } from '../answer/card-schema.js';
import type { GameOption } from './games.js';

export type KeyState = 'missing' | 'checking' | 'valid' | 'invalid' | 'no_credit' | 'unreachable' | 'no_keyring';

export type AskErrorKind = 'timeout' | 'network' | 'auth' | 'no_credit' | 'no_wiki_data';

/** Spec 006: a wiki picture for one name on the card. */
export interface CardPicture {
  src: string; // data:image/(png|jpeg|webp|gif);base64,...
  width: number;
  height: number;
  pageTitle: string;
}

/** `pictures` is keyed by the name as written on the card; `{}` when there are none (spec 006). */
export type AskResult
  = | { status: 'ok'; requestId: string; card: ActionCard; followUps: string[]; usedFallback: boolean; pictures: Record<string, CardPicture> }
    | { status: 'error'; requestId: string; kind: AskErrorKind; message: string; retryable: boolean }
    | { status: 'stale'; requestId: string };

/** Spec 007, contracts/ipc.md: one row of the recent-question list. */
export interface HistoryItem {
  question: string;
  answeredAt: string; // ISO 8601
}

/** Spec 007: a saved card opened from the list, with pictures looked up again. No model call. */
export type HistoryOpenResult
  = | { status: 'ok'; question: string; card: ActionCard; followUps: string[]; pictures: Record<string, CardPicture>; answeredAt: string }
    | { status: 'missing' };

export interface AppState {
  keyState: KeyState;
  hasWikiData: boolean;
  syncCommand: string;
  hotkey: string;
  hotkeyError: string | null;
  disclosureAccepted: boolean;
  /** The app version from package.json, shown in the overlay. */
  version: string;
  /** The current game, DST when unset. */
  game: GameOption;
  /** The setup list; one entry for now. */
  games: GameOption[];
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CompanionApi {
  appState(): Promise<AppState>;
  saveKey(apiKey: string): Promise<{ keyState: KeyState; message: string | null }>;
  acceptDisclosure(game: string): Promise<void>;
  ask(requestId: string, question: string): Promise<AskResult>;
  cancel(requestId: string): Promise<void>;
  listHistory(): Promise<HistoryItem[]>;
  openHistory(question: string): Promise<HistoryOpenResult>;
  clearHistory(): Promise<void>;
  hide(): void;
  pin(rect: Rect): void;
  unpin(): void;
  /** Pinned state: the pointer entered (true) or left (false) the card (FR-003). */
  onShown(callback: () => void): void;
  onToggleHide(callback: () => void): void;
}

declare global {
  interface Window {
    companion: CompanionApi;
  }
}
