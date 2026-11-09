import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionCard } from '../../src/answer/card-schema.js';
import { startApp } from '../../src/renderer/main.js';
import type { AppState, AskResult, HistoryItem, HistoryOpenResult, Rect } from '../../src/shared/ipc-types.js';

const card: ActionCard = {
  type: 'craft', item: 'Spear', station: 'Science Machine',
  directIngredients: [{ name: 'Rope', qty: 1 }], rawMaterials: [{ name: 'Cut Grass', qty: 3, source: 'Grass Tuft' }], steps: ['Craft it'],
};
const ready: AppState = { keyState: 'valid', hasWikiData: true, syncCommand: 'pnpm sync', hotkey: 'Ctrl+Shift+Space', hotkeyError: null, disclosureAccepted: true, version: '1.2.3',
  game: { id: 'dst', name: 'Don\'t Starve Together' }, games: [{ id: 'dst', name: 'Don\'t Starve Together' }] };

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

let root: HTMLElement;
let api: ReturnType<typeof fakeApi>;

function fakeApi(state: AppState = ready) {
  const listeners = { shown: [] as (() => void)[], toggle: [] as (() => void)[] };
  const pending = new Map<string, (r: AskResult) => void>();
  const ask = vi.fn<(requestId: string, question: string) => Promise<AskResult>>((requestId) => {
    const d = deferred<AskResult>();
    pending.set(requestId, d.resolve);
    return d.promise;
  });
  return {
    pending,
    shown: () => listeners.shown.forEach(f => f()),
    toggleHide: () => listeners.toggle.forEach(f => f()),
    appState: vi.fn(() => Promise.resolve(state)),
    saveKey: vi.fn(() => Promise.resolve({ keyState: 'valid' as const, message: null })),
    acceptDisclosure: vi.fn<(game: string) => Promise<void>>(() => Promise.resolve()),
    ask,
    cancel: vi.fn(() => Promise.resolve()),
    listHistory: vi.fn<() => Promise<HistoryItem[]>>(() => Promise.resolve([])),
    openHistory: vi.fn<(question: string) => Promise<HistoryOpenResult>>(() => Promise.resolve({ status: 'missing' })),
    clearHistory: vi.fn(() => Promise.resolve()),
    hide: vi.fn(),
    pin: vi.fn<(rect: Rect) => void>(),
    unpin: vi.fn(),
    onShown: (cb: () => void) => listeners.shown.push(cb),
    onToggleHide: (cb: () => void) => listeners.toggle.push(cb),
  };
}

const flush = () => new Promise(r => setTimeout(r, 0));
const input = () => root.querySelector<HTMLInputElement>('input.question')!;
function submit(text: string) {
  input().value = text;
  input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
}
const lastId = () => api.ask.mock.calls.at(-1)![0];
async function answer(result: Partial<AskResult> & { status: AskResult['status'] }) {
  const id = lastId();
  api.pending.get(id)!({ requestId: id, ...result } as AskResult);
  await flush();
}

beforeEach(async () => {
  document.body.innerHTML = '<div id="root"></div>';
  root = document.getElementById('root')!;
  api = fakeApi();
  await startApp(root, api);
  api.shown();
});

describe('overlay state machine', () => {
  it('I4: a finished setup opens the overlay with a hint naming the game', () => {
    expect(root.querySelector('.setup')).toBeNull();
    expect(input().placeholder).toBe('Ask about Don\'t Starve Together…');
  });

  it('US1-1: overlay:shown shows and focuses the question box', () => {
    expect(input()).not.toBeNull();
    expect(document.activeElement).toBe(input());
  });

  it('shows the app version under the overlay, but not next to a pinned card', async () => {
    expect(root.querySelector('.version')?.textContent).toBe('v1.2.3');
    submit('q');
    await answer({ status: 'ok', card, followUps: [], usedFallback: false, pictures: {} });
    expect(root.querySelector('.version')).not.toBeNull();
    root.querySelector<HTMLButtonElement>('[data-action="pin"]')!.click();
    expect(root.querySelector('.version')).toBeNull();
  });

  it('a colour swatch above the question box sets the text colour and is remembered', async () => {
    const swatches = () => [...root.querySelectorAll<HTMLButtonElement>('.colors__swatch')];
    expect(swatches()).toHaveLength(5);
    swatches()[1]!.click();
    expect(document.documentElement.style.getPropertyValue('--fg')).toBe('#5ce1ff');
    expect(swatches()[1]!.getAttribute('aria-pressed')).toBe('true');
    expect(localStorage.getItem('textColor')).toBe('#5ce1ff');
    document.documentElement.style.removeProperty('--fg');
    await startApp(root, fakeApi());
    expect(document.documentElement.style.getPropertyValue('--fg')).toBe('#5ce1ff');
    localStorage.clear();
  });

  it('US1-2: Esc hides the overlay', () => {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(api.hide).toHaveBeenCalled();
    expect(root.querySelector('input.question')).toBeNull();
  });

  it('007: reopening after Esc, the hotkey or Dismiss shows an empty box and the recent questions, no card', async () => {
    submit('Làm Spear cần gì?');
    await answer({ status: 'ok', card, followUps: [], usedFallback: false, pictures: {} });
    api.listHistory.mockResolvedValue([{ question: 'Làm Spear cần gì?', answeredAt: new Date().toISOString() }]);
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    api.shown();
    await flush();
    expect(root.querySelector('.card')).toBeNull();
    expect(input().value).toBe('');
    expect(root.querySelector('.history button')?.textContent).toBe('Làm Spear cần gì?');

    api.toggleHide();
    api.shown();
    await flush();
    expect(root.querySelector('.card')).toBeNull();
    expect(root.querySelector('.history')).not.toBeNull();

    submit('q2');
    await answer({ status: 'ok', card, followUps: [], usedFallback: false, pictures: {} });
    root.querySelector<HTMLButtonElement>('[data-action="dismiss"]')!.click();
    api.shown();
    expect(root.querySelector('.card')).toBeNull();
    expect(api.ask).toHaveBeenCalledTimes(2);
  });

  it('hiding while a question is processing cancels it and clears the box', () => {
    submit('q3');
    const id = lastId();
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(api.cancel).toHaveBeenCalledWith(id);
    api.shown();
    expect(root.querySelector('.processing')).toBeNull();
    expect(input().value).toBe('');
  });

  it('the hotkey while shown hides the overlay', () => {
    api.toggleHide();
    expect(api.hide).toHaveBeenCalled();
  });

  it('US1-3: shows processing before ask is called', () => {
    let processingAtCall = false;
    api.ask.mockImplementationOnce((requestId: string) => {
      processingAtCall = root.querySelector('.processing') !== null;
      const d = deferred<AskResult>();
      api.pending.set(requestId, d.resolve);
      return d.promise;
    });
    submit('Làm Spear cần gì?');
    expect(processingAtCall).toBe(true);
  });

  it('shows the card, and ignores stale results', async () => {
    submit('Làm Spear cần gì?');
    await answer({ status: 'ok', card, followUps: [], usedFallback: false, pictures: {} });
    expect(root.querySelector('.card')?.textContent).toContain('Spear');
    submit('again');
    await answer({ status: 'stale' });
    expect(root.querySelector('.processing')).not.toBeNull();
  });

  it('a new submit while processing uses a new requestId', () => {
    submit('one');
    submit('two');
    const ids = api.ask.mock.calls.map(c => c[0]);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });

  it('a late result for a replaced request is ignored', async () => {
    submit('one');
    const first = lastId();
    submit('two');
    api.pending.get(first)!({ status: 'ok', requestId: first, card, followUps: [], usedFallback: false, pictures: {} });
    await flush();
    expect(root.querySelector('.card')).toBeNull();
  });

  it('shows errors with a retry that re-sends the same question', async () => {
    submit('Deerclops bao nhiêu máu?');
    await answer({ status: 'error', kind: 'network', message: 'Could not reach Ollama Cloud.', retryable: true });
    expect(root.querySelector('.error')?.textContent).toContain('Could not reach Ollama Cloud.');
    root.querySelector<HTMLButtonElement>('[data-action="retry"]')!.click();
    expect(api.ask.mock.calls.at(-1)![1]).toBe('Deerclops bao nhiêu máu?');
    expect(api.ask.mock.calls[0]![0]).not.toBe(api.ask.mock.calls[1]![0]);
  });

  it('no_wiki_data shows the sync command', async () => {
    submit('q');
    await answer({ status: 'error', kind: 'no_wiki_data', message: 'No wiki data found. Run `pnpm sync` first.', retryable: false });
    expect(root.textContent).toContain('pnpm sync');
  });

  it('auth errors open the key screen', async () => {
    submit('q');
    await answer({ status: 'error', kind: 'auth', message: 'Ollama Cloud rejected the API key.', retryable: true });
    expect(root.querySelector('.setup')).not.toBeNull();
    expect(root.querySelector('[data-action="replace"]')).not.toBeNull();
  });

  it('US1-4: pin sends the card rect, and US1-5: dismiss hides', async () => {
    submit('q');
    await answer({ status: 'ok', card, followUps: [], usedFallback: false, pictures: {} });
    root.querySelector<HTMLButtonElement>('[data-action="pin"]')!.click();
    expect(Object.keys(api.pin.mock.calls[0]![0]).sort()).toEqual(['height', 'width', 'x', 'y']);
    expect(root.querySelector('.question')).toBeNull(); // measured in the pinned layout
    root.querySelector<HTMLButtonElement>('[data-action="dismiss"]')!.click();
    expect(api.hide).toHaveBeenCalled();
    expect(root.querySelector('.card')).toBeNull();
  });

  it('US5-2: follow-ups render and submit a new question', async () => {
    submit('Làm Spear cần gì?');
    await answer({ status: 'ok', card, followUps: ['Kiếm Cut Grass ở đâu?'], usedFallback: false, pictures: {} });
    const button = root.querySelector<HTMLButtonElement>('[data-follow-up]')!;
    expect(button.textContent).toBe('Kiếm Cut Grass ở đâu?');
    const before = lastId();
    button.click();
    expect(api.ask.mock.calls.at(-1)![1]).toBe('Kiếm Cut Grass ở đâu?');
    expect(lastId()).not.toBe(before);
  });

  it('a not-found card shows no follow-ups', async () => {
    submit('q');
    await answer({ status: 'ok', card: { type: 'generic', title: 'Not found', points: ['x'], notFound: true }, followUps: ['x?'], usedFallback: false });
    expect(root.querySelector('[data-follow-up]')).toBeNull();
  });
});

describe('startup', () => {
  it('shows the key screen until the key is valid and the disclosure accepted', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    root = document.getElementById('root')!;
    api = fakeApi({ ...ready, keyState: 'missing', disclosureAccepted: false });
    await startApp(root, api);
    expect(root.querySelector('.setup')).not.toBeNull();
    expect(root.querySelector('.version')?.textContent).toBe('v1.2.3');
    root.querySelector('input')!.value = 'sk-1';
    root.querySelector<HTMLButtonElement>('[data-action="save"]')!.click();
    await flush();
    expect(api.acceptDisclosure).toHaveBeenCalledWith('dst');
    expect(api.saveKey).toHaveBeenCalledWith('sk-1');
    expect(root.querySelector('input.question')).not.toBeNull();
  });

  it('Continue with a valid key saves the selected game', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    root = document.getElementById('root')!;
    api = fakeApi({ ...ready, disclosureAccepted: false });
    await startApp(root, api);
    root.querySelector<HTMLButtonElement>('[data-action="accept"]')!.click();
    await flush();
    expect(api.acceptDisclosure).toHaveBeenCalledWith('dst');
    expect(root.querySelector('input.question')).not.toBeNull();
  });

  it('Esc and the hotkey hide the key screen, and showing again returns to it', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    root = document.getElementById('root')!;
    api = fakeApi({ ...ready, keyState: 'missing', disclosureAccepted: false });
    api.saveKey.mockResolvedValueOnce({ keyState: 'invalid' as const, message: 'Ollama Cloud rejected the API key.' } as never);
    await startApp(root, api);
    root.querySelector('input')!.value = 'sk-wrong';
    root.querySelector<HTMLButtonElement>('[data-action="save"]')!.click();
    await flush();

    root.querySelector('input')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(api.hide).toHaveBeenCalledTimes(1);
    api.shown();
    expect(root.querySelector('.setup')?.textContent).toContain('rejected');

    api.toggleHide();
    expect(api.hide).toHaveBeenCalledTimes(2);
    api.shown();
    expect(root.querySelector('.setup')?.textContent).toContain('rejected');
  });

  it('shows the hotkey error banner and opens the overlay', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    root = document.getElementById('root')!;
    api = fakeApi({ ...ready, hotkeyError: 'Ctrl+Shift+Space is taken. Change "hotkey" in settings.json.' });
    await startApp(root, api);
    expect(root.querySelector('.banner')?.textContent).toContain('settings.json');
    expect(root.querySelector('input.question')).not.toBeNull();
  });
});

describe('recent questions (007)', () => {
  const items: HistoryItem[] = [
    { question: 'Làm Spear cần gì?', answeredAt: new Date().toISOString() },
    { question: 'How do I beat a Spider in the dark without armor or weapons?', answeredAt: new Date().toISOString() },
  ];
  const opened = (question: string): HistoryOpenResult => ({ status: 'ok', question, card, followUps: ['Kiếm Cut Grass ở đâu?'], pictures: {}, answeredAt: items[0]!.answeredAt });
  const list = () => root.querySelector<HTMLElement>('.history');
  const entries = () => [...root.querySelectorAll<HTMLButtonElement>('.history li:not(.history__footer) button')];
  const key = (target: Element, k: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  const type = (text: string) => {
    input().value = text;
    input().dispatchEvent(new Event('input', { bubbles: true }));
  };
  async function showList() {
    api.listHistory.mockResolvedValue(items);
    api.openHistory.mockImplementation(q => Promise.resolve(opened(q)));
    api.shown();
    await flush();
  }

  it('US1-1: lists the questions under the empty box, in order, with the full text as title', async () => {
    await showList();
    expect(entries().map(b => b.textContent)).toEqual(items.map(i => i.question));
    expect(entries()[1]!.title).toBe(items[1]!.question);
    expect(list()!.hidden).toBe(false);
  });

  it('US1-3: typing hides the list and clearing the box shows it again', async () => {
    await showList();
    type('a');
    expect(list()!.hidden).toBe(true);
    type('');
    expect(list()!.hidden).toBe(false);
  });

  it('US1-4: no list and no placeholder with no history', async () => {
    api.shown();
    await flush();
    expect(list()).toBeNull();
  });

  it('FR-004: no list while processing or while a card is on screen', async () => {
    await showList();
    submit('q');
    expect(list()).toBeNull();
    await answer({ status: 'ok', card, followUps: [], usedFallback: false, pictures: {} });
    type('');
    expect(list()).toBeNull();
  });

  it('US2-1: a click opens the saved card with no ask, its time and Ask again', async () => {
    await showList();
    entries()[0]!.click();
    await flush();
    expect(api.openHistory).toHaveBeenCalledWith('Làm Spear cần gì?');
    expect(api.ask).not.toHaveBeenCalled();
    expect(root.querySelector('.card')?.textContent).toContain('Spear');
    expect(root.querySelector('.card__answered')).not.toBeNull();
    expect(root.querySelector('[data-action="ask-again"]')).not.toBeNull();
  });

  it('SC-003: Arrow Down then Enter opens the newest entry; arrows move and Up returns to the box', async () => {
    await showList();
    key(input(), 'ArrowDown');
    expect(document.activeElement).toBe(entries()[0]);
    key(entries()[0]!, 'ArrowDown');
    expect(document.activeElement).toBe(entries()[1]);
    key(entries()[1]!, 'ArrowUp');
    key(entries()[0]!, 'ArrowUp');
    expect(document.activeElement).toBe(input());
    key(input(), 'ArrowDown');
    key(entries()[0]!, 'Enter');
    await flush();
    expect(api.openHistory).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.card')).not.toBeNull();
  });

  it('US2-3: Ask again asks with the full question and the new card has no time or Ask again', async () => {
    await showList();
    entries()[1]!.click();
    await flush();
    root.querySelector<HTMLButtonElement>('[data-action="ask-again"]')!.click();
    expect(api.ask.mock.calls.at(-1)![1]).toBe(items[1]!.question);
    expect(root.querySelector('.processing')).not.toBeNull();
    await answer({ status: 'ok', card, followUps: [], usedFallback: false, pictures: {} });
    expect(root.querySelector('.card__answered')).toBeNull();
    expect(root.querySelector('[data-action="ask-again"]')).toBeNull();
  });

  it('a missing entry refreshes the list instead of showing a card', async () => {
    await showList();
    api.openHistory.mockResolvedValueOnce({ status: 'missing' });
    api.listHistory.mockResolvedValue([items[1]!]);
    entries()[0]!.click();
    await flush();
    await flush();
    expect(root.querySelector('.card')).toBeNull();
    expect(entries().map(b => b.textContent)).toEqual([items[1]!.question]);
  });

  it('FR-012: Back on an opened card returns to the empty box and the list, with no ask', async () => {
    await showList();
    entries()[0]!.click();
    await flush();
    root.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
    await flush();
    expect(root.querySelector('.card')).toBeNull();
    expect(input().value).toBe('');
    expect(entries().map(b => b.textContent)).toEqual(items.map(i => i.question));
    expect(api.ask).not.toHaveBeenCalled();
  });

  it('FR-012: Back from a pinned opened card unpins it', async () => {
    await showList();
    entries()[0]!.click();
    await flush();
    root.querySelector<HTMLButtonElement>('[data-action="pin"]')!.click();
    const pin = root.querySelector<HTMLButtonElement>('[data-action="pin"]')!;
    expect(pin.getAttribute('aria-pressed')).toBe('true');
    expect(pin.getAttribute('data-tip')).toBe('Bỏ ghim');
    root.querySelector<HTMLButtonElement>('[data-action="back"]')!.click();
    expect(api.unpin).toHaveBeenCalled();
    expect(root.querySelector('.card')).toBeNull();
  });

  it('FR-011: Clear history empties the list and asks main to clear it', async () => {
    await showList();
    const clear = root.querySelector<HTMLButtonElement>('.history__clear')!;
    expect(clear.textContent).toBe('');
    expect(clear.getAttribute('data-tip')).toBe('Clear history');
    expect(clear.closest('li')).toBe(list()!.lastElementChild);
    api.listHistory.mockResolvedValue([]);
    clear.click();
    await flush();
    expect(api.clearHistory).toHaveBeenCalledTimes(1);
    expect(list()).toBeNull();
  });

  it('US2-4: an opened card pins and follows up like any card', async () => {
    await showList();
    entries()[0]!.click();
    await flush();
    root.querySelector<HTMLButtonElement>('[data-action="pin"]')!.click();
    expect(api.pin).toHaveBeenCalled();
    root.querySelector<HTMLButtonElement>('[data-follow-up]')!.click();
    expect(api.unpin).toHaveBeenCalled();
    expect(api.ask.mock.calls.at(-1)![1]).toBe('Kiếm Cut Grass ở đâu?');
  });
});
