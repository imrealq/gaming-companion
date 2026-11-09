// contracts/ipc.md: the only channels the renderer can reach.
import type { AppState, AskResult, HistoryItem, HistoryOpenResult, KeyState, Rect } from '../shared/ipc-types.js';

export interface IpcLike {
  handle(channel: string, listener: (event: unknown, ...args: unknown[]) => unknown): void;
  on(channel: string, listener: (event: unknown, ...args: unknown[]) => void): void;
}

export interface IpcHandlers {
  appState(): Promise<AppState>;
  saveKey(apiKey: string): Promise<{ keyState: KeyState; message: string | null }>;
  acceptDisclosure(game: string): void;
  ask(requestId: string, question: string): Promise<AskResult>;
  cancel(requestId: string): void;
  listHistory(): HistoryItem[];
  openHistory(question: string): Promise<HistoryOpenResult>;
  clearHistory(): void;
  hide(): void;
  pin(rect: Rect): void;
  unpin(): void;
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '');
const field = (payload: unknown, key: string): unknown => (typeof payload === 'object' && payload !== null ? (payload as Record<string, unknown>)[key] : undefined);

function rect(payload: unknown): Rect {
  const r = field(payload, 'rect');
  const n = (key: string) => Number(field(r, key)) || 0;
  return { x: n('x'), y: n('y'), width: n('width'), height: n('height') };
}

export function registerIpc(ipc: IpcLike, h: IpcHandlers): void {
  ipc.handle('app:state', () => h.appState());
  ipc.handle('settings:saveKey', (_e, payload) => h.saveKey(str(field(payload, 'apiKey'))));
  ipc.handle('settings:acceptDisclosure', (_e, payload) => h.acceptDisclosure(str(field(payload, 'game'))));
  ipc.handle('question:ask', (_e, payload) => h.ask(str(field(payload, 'requestId')), str(field(payload, 'question'))));
  ipc.handle('question:cancel', (_e, payload) => h.cancel(str(field(payload, 'requestId'))));
  ipc.handle('history:list', () => h.listHistory());
  ipc.handle('history:open', (_e, payload) => h.openHistory(str(field(payload, 'question'))));
  ipc.handle('history:clear', () => h.clearHistory());
  ipc.on('overlay:hide', () => h.hide());
  ipc.on('overlay:pin', (_e, payload) => h.pin(rect(payload)));
  ipc.on('overlay:unpin', () => h.unpin());
}
