// Overlay state machine from data-model.md: hidden → input → processing → showing → pinned, with error and retry.
import type { ActionCard } from '../answer/card-schema.js';
import { detectLang } from '../answer/lang.js';
import type { AppState, AskResult, CardPicture, CompanionApi, HistoryItem, KeyState } from '../shared/ipc-types.js';
import { iconButton, renderCard } from './cards.js';
import { renderSetup } from './setup.js';

/** Text colours for the overlay, all high contrast on the dark panel. The first is the default. */
export const TEXT_COLORS = [
  { name: 'Vàng', value: '#ffe14d' },
  { name: 'Xanh ngọc', value: '#5ce1ff' },
  { name: 'Xanh lá', value: '#7dff8a' },
  { name: 'Hồng', value: '#ff9ed8' },
  { name: 'Tím nhạt', value: '#c9b6ff' },
];
const COLOR_KEY = 'textColor';

function savedColor(): string {
  try {
    const saved = localStorage.getItem(COLOR_KEY);
    if (TEXT_COLORS.some(c => c.value === saved)) return saved!;
  }
  catch { /* storage blocked: use the default */ }
  return TEXT_COLORS[0]!.value;
}

type View
  = | { name: 'setup'; keyState: KeyState; message: string | null }
    | { name: 'hidden' }
    | { name: 'input' }
    | { name: 'processing'; question: string }
    // `answeredAt` is set only for a card opened from history (spec 007).
    | { name: 'showing' | 'pinned'; question: string; card: ActionCard; followUps: string[]; pictures: Record<string, CardPicture>; answeredAt?: string }
    | { name: 'error'; question: string; message: string; retryable: boolean };

export async function startApp(root: HTMLElement, api: CompanionApi): Promise<void> {
  const app: AppState = await api.appState();
  let view: View = app.keyState !== 'valid' || !app.disclosureAccepted
    ? { name: 'setup', keyState: app.keyState, message: null }
    : app.hotkeyError ? { name: 'input' } : { name: 'hidden' };
  let draft = '';
  let currentId: string | null = null;
  let counter = 0;
  let lastKey: string | null = null;
  let game = app.game.id;
  let lastQuestion: string | null = null;
  let textColor = savedColor();
  document.documentElement.style.setProperty('--fg', textColor);
  /** Spec 007: the current game's recent questions, refetched whenever the empty box is shown. */
  let history: HistoryItem[] = [];
  const showsHistory = () => view.name === 'input' && draft.trim() === '';

  const setView = (next: View) => {
    view = next;
    render();
    if (showsHistory()) refreshHistory();
  };

  function refreshHistory(): void {
    void api.listHistory().then((items) => {
      history = items;
      if (view.name === 'input') render();
    });
  }

  /** Spec 007 FR-005: show the saved card; no model call. */
  const openHistory = (question: string) => {
    void api.openHistory(question).then((result) => {
      if (view.name !== 'input') return; // the player moved on while it loaded
      if (result.status === 'missing') return refreshHistory();
      draft = result.question;
      lastQuestion = result.question;
      setView({ name: 'showing', question: result.question, card: result.card, followUps: result.followUps, pictures: result.pictures, answeredAt: result.answeredAt });
    });
  };

  /** Spec 007: the overlay reopens on an empty box with the recent questions; the last card is the top entry. */
  const hide = () => {
    if (currentId) void api.cancel(currentId);
    currentId = null;
    draft = '';
    // The key screen keeps its state, so showing the overlay again returns to it.
    if (view.name !== 'setup') setView({ name: 'hidden' });
    api.hide();
  };

  const submit = (question: string) => {
    const text = question.trim();
    if (!text) return;
    draft = text;
    lastQuestion = text;
    const requestId = `r${Date.now()}-${++counter}`;
    currentId = requestId;
    setView({ name: 'processing', question: text }); // before the IPC call (SC-002)
    void api.ask(requestId, text).then(result => onResult(result, text));
  };

  const onResult = (result: AskResult, question: string) => {
    if (result.status === 'stale' || result.requestId !== currentId) return;
    currentId = null;
    if (result.status === 'ok') {
      setView({ name: 'showing', question, card: result.card, followUps: result.followUps, pictures: result.pictures });
    }
    else if (result.kind === 'auth' || result.kind === 'no_credit') {
      setView({ name: 'setup', keyState: result.kind === 'auth' ? 'invalid' : 'no_credit', message: result.message });
    }
    else {
      setView({ name: 'error', question, message: result.message, retryable: result.retryable });
    }
  };

  const saveKey = async (key: string) => {
    lastKey = key;
    setView({ name: 'setup', keyState: 'checking', message: null });
    await api.acceptDisclosure(game);
    const { keyState, message } = await api.saveKey(key);
    setView(keyState === 'valid' ? { name: 'input' } : { name: 'setup', keyState, message });
  };

  const setupActions = {
    save: (key: string, selected: string) => {
      game = selected;
      void saveKey(key);
    },
    accept: (selected: string) => {
      game = selected;
      void api.acceptDisclosure(game).then(() => setView({ name: 'input' }));
    },
    retry: () => {
      if (lastKey) void saveKey(lastKey);
      else if (lastQuestion) submit(lastQuestion);
    },
    replace: () => {
      lastKey = null;
    },
  };

  function questionBox(): HTMLInputElement {
    const input = document.createElement('input');
    input.className = 'question';
    input.placeholder = `Ask about ${app.games.find(g => g.id === game)?.name ?? app.game.name}…`;
    input.value = draft;
    input.addEventListener('input', () => {
      draft = input.value;
      root.querySelector('.history')?.toggleAttribute('hidden', !showsHistory()); // FR-004: only under an empty box
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit(input.value);
      else if (e.key === 'ArrowDown') {
        root.querySelector<HTMLButtonElement>('.history:not([hidden]) button')?.focus();
        e.preventDefault();
      }
    });
    return input;
  }

  function colorPicker(): HTMLElement {
    const row = document.createElement('div');
    row.className = 'colors';
    for (const c of TEXT_COLORS) {
      const b = document.createElement('button');
      b.className = 'colors__swatch';
      b.title = c.name;
      b.style.background = c.value;
      b.dataset.color = c.value;
      b.setAttribute('aria-pressed', String(c.value === textColor));
      b.addEventListener('click', () => {
        textColor = c.value;
        document.documentElement.style.setProperty('--fg', textColor);
        try {
          localStorage.setItem(COLOR_KEY, textColor);
        }
        catch { /* not saved: the colour lasts until the app restarts */ }
        render();
      });
      row.append(b);
    }
    return row;
  }

  /** Spec 007 FR-008: arrow keys move through the list, Enter or a click opens an entry. */
  function historyList(): HTMLElement {
    const list = document.createElement('ul');
    list.className = 'history';
    for (const item of history) {
      const li = document.createElement('li');
      const button = document.createElement('button');
      button.textContent = item.question;
      button.title = item.question;
      button.addEventListener('click', () => openHistory(item.question));
      li.append(button);
      list.append(li);
    }
    // FR-011: bottom left of the list.
    const clear = iconButton('clear', 'clear', 'Clear history');
    clear.classList.add('history__clear');
    clear.addEventListener('click', () => {
      void api.clearHistory().then(() => {
        history = [];
        render();
      });
    });
    const footer = document.createElement('li');
    footer.className = 'history__footer';
    footer.append(clear);
    list.append(footer);
    list.addEventListener('keydown', (e) => {
      const buttons = [...list.querySelectorAll('button')];
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      if (i < 0) return;
      if (e.key === 'ArrowDown') buttons[Math.min(i + 1, buttons.length - 1)]!.focus();
      else if (e.key === 'ArrowUp') (i === 0 ? root.querySelector<HTMLInputElement>('input.question') : buttons[i - 1])?.focus();
      else if (e.key === 'Enter') buttons[i]!.click();
      else return;
      e.preventDefault(); // Enter would also click the button
    });
    return list;
  }

  function cardView(v: Extract<View, { name: 'showing' | 'pinned' }>): HTMLElement {
    const el = renderCard(v.card, detectLang(v.question), v.followUps, v.pictures, v.answeredAt);
    el.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const follow = target.closest<HTMLElement>('[data-follow-up]');
      const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
      if (follow?.dataset.followUp) {
        if (v.name === 'pinned') api.unpin();
        submit(follow.dataset.followUp);
      }
      else if (action === 'ask-again') {
        submit(v.question);
      }
      else if (action === 'back') {
        if (v.name === 'pinned') api.unpin();
        draft = '';
        setView({ name: 'input' });
      }
      else if (action === 'dismiss') {
        hide();
      }
      else if (action === 'pin' && v.name === 'showing') {
        setView({ ...v, name: 'pinned' });
        // Measure after the re-render: the pinned view drops the question box, so the card moves up.
        const r = root.querySelector('.card')!.getBoundingClientRect();
        api.pin({ x: r.x, y: r.y, width: r.width, height: r.height });
      }
      else if (action === 'pin') {
        api.unpin();
        setView({ ...v, name: 'showing' });
      }
    });
    if (v.name === 'pinned') {
      const pin = el.querySelector<HTMLElement>('[data-action="pin"]')!;
      const label = detectLang(v.question) === 'vi' ? 'Bỏ ghim' : 'Unpin';
      pin.dataset.tip = label;
      pin.setAttribute('aria-label', label);
      pin.setAttribute('aria-pressed', 'true');
    }
    return el;
  }

  function render(): void {
    root.replaceChildren();
    if (view.name === 'hidden') return;
    if (app.hotkeyError) root.append(panel('banner', app.hotkeyError));
    if (!app.hasWikiData && view.name !== 'setup') {
      root.append(panel('banner', `No wiki data found. Run \`${app.syncCommand}\` first.`));
    }

    if (view.name === 'setup') {
      root.append(renderSetup({ keyState: view.keyState, message: view.message, game, games: app.games }, setupActions), versionTag());
      root.querySelector('input')?.focus();
      return;
    }

    let input: HTMLInputElement | null = null;
    if (view.name !== 'pinned') {
      input = questionBox();
      root.append(colorPicker(), input);
    }
    if (view.name === 'input' && history.length > 0) {
      const list = historyList();
      list.hidden = !showsHistory();
      root.append(list);
    }
    if (view.name === 'processing') {
      root.append(panel('processing', detectLang(view.question) === 'vi' ? 'Đang tra wiki' : 'Searching the wiki'));
    }
    else if (view.name === 'showing' || view.name === 'pinned') {
      root.append(cardView(view));
    }
    else if (view.name === 'error') {
      const box = panel('error', view.message);
      if (view.retryable) {
        const retry = document.createElement('button');
        retry.textContent = 'Retry';
        retry.dataset.action = 'retry';
        const question = view.question;
        retry.addEventListener('click', () => submit(question));
        box.append(retry);
      }
      root.append(box);
    }
    // A pinned card stays alone on screen over the game.
    if (view.name !== 'pinned') root.append(versionTag());
    input?.focus();
  }

  /** The version, so a player can include it in a bug report. */
  function versionTag(): HTMLElement {
    const tag = document.createElement('p');
    tag.className = 'version';
    tag.textContent = `v${app.version}`;
    return tag;
  }

  api.onShown(() => {
    if (view.name === 'setup') return render();
    setView(view.name === 'hidden' || view.name === 'pinned' ? { name: 'input' } : view);
  });
  api.onToggleHide(() => hide());
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && view.name !== 'hidden') hide();
  });

  render();
}

function panel(className: string, text: string): HTMLElement {
  const box = document.createElement('div');
  box.className = `panel ${className}`;
  const p = document.createElement('p');
  p.textContent = text;
  box.append(p);
  return box;
}

const rootEl = typeof document !== 'undefined' ? document.getElementById('root') : null;
if (rootEl && typeof window !== 'undefined' && 'companion' in window) void startApp(rootEl, window.companion);
