// contracts/ipc.md: window.companion, with no Node access in the renderer.
import { contextBridge, ipcRenderer } from 'electron';
import type { AppState, AskResult, CompanionApi, HistoryItem, HistoryOpenResult, KeyState } from '../shared/ipc-types.js';

const api: CompanionApi = {
  appState: () => ipcRenderer.invoke('app:state') as Promise<AppState>,
  saveKey: apiKey => ipcRenderer.invoke('settings:saveKey', { apiKey }) as Promise<{ keyState: KeyState; message: string | null }>,
  acceptDisclosure: game => ipcRenderer.invoke('settings:acceptDisclosure', { game }) as Promise<void>,
  ask: (requestId, question) => ipcRenderer.invoke('question:ask', { requestId, question }) as Promise<AskResult>,
  cancel: requestId => ipcRenderer.invoke('question:cancel', { requestId }) as Promise<void>,
  listHistory: () => ipcRenderer.invoke('history:list') as Promise<HistoryItem[]>,
  openHistory: question => ipcRenderer.invoke('history:open', { question }) as Promise<HistoryOpenResult>,
  clearHistory: () => ipcRenderer.invoke('history:clear') as Promise<void>,
  hide: () => ipcRenderer.send('overlay:hide'),
  pin: rect => ipcRenderer.send('overlay:pin', { rect }),
  unpin: () => ipcRenderer.send('overlay:unpin'),
  onShown: (callback) => {
    ipcRenderer.on('overlay:shown', () => callback());
  },
  onToggleHide: (callback) => {
    ipcRenderer.on('overlay:toggleHide', () => callback());
  },
};

contextBridge.exposeInMainWorld('companion', api);
