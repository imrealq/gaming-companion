// US3: key screen with the Ollama Cloud disclosure (FR-012).
import type { GameOption } from '../shared/games.js';
import type { KeyState } from '../shared/ipc-types.js';

export interface SetupView {
  keyState: KeyState;
  message: string | null;
  /** The selected game id. */
  game: string;
  games: GameOption[];
}

export interface SetupActions {
  save(apiKey: string, game: string): void;
  /** The key is already valid (for example from OLLAMA_API_KEY); only the disclosure is left. */
  accept(game: string): void;
  retry(): void;
  replace(): void;
}

const STATUS: Partial<Record<KeyState, string>> = {
  checking: 'Checking the key with Ollama Cloud…',
  invalid: 'Ollama Cloud rejected this key. Check it and try again, or enter another key.',
  no_credit: 'This Ollama Cloud account has no credit or has reached its quota.',
  unreachable: 'Could not reach Ollama Cloud. The key is kept; check the connection and retry.',
  no_keyring: 'No system keyring is available, so the key cannot be stored securely. '
    + 'Unlock or install a keyring (for example gnome-keyring), or start the app with OLLAMA_API_KEY set.',
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function renderSetup(view: SetupView, actions: SetupActions): HTMLElement {
  const root = el('section', 'panel setup');
  root.append(
    el('h2', undefined, 'Connect Ollama Cloud'),
    el('p', 'disclosure', 'To answer, your questions and wiki excerpts are sent to Ollama Cloud with your API key. '
    + 'The key is stored encrypted on this computer and is never logged.'),
  );

  // 005 FR-001: the game list, with the current game selected.
  const select = el('select', 'question');
  select.id = 'setup-game';
  for (const g of view.games) {
    const option = el('option', undefined, g.name);
    option.value = g.id;
    select.append(option);
  }
  select.value = view.game;
  select.disabled = view.keyState === 'checking';
  const label = el('label', 'field', 'Game');
  label.htmlFor = select.id;
  root.append(label, select);

  if (view.keyState === 'valid') {
    const accept = el('button', undefined, 'Continue');
    accept.dataset.action = 'accept';
    accept.addEventListener('click', () => actions.accept(select.value));
    root.append(accept);
    return root;
  }

  const input = el('input', 'question');
  input.type = 'password';
  input.placeholder = 'Ollama Cloud API key';
  input.autocomplete = 'off';
  const save = el('button', undefined, 'Save');
  save.dataset.action = 'save';
  const submit = () => {
    const key = input.value.trim();
    if (key) actions.save(key, select.value);
  };
  save.addEventListener('click', submit);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit();
  });

  const checking = view.keyState === 'checking';
  input.disabled = checking;
  save.disabled = checking;

  const row = el('div', 'row');
  row.append(input, save);
  root.append(row);

  const status = view.message ?? STATUS[view.keyState];
  if (status) {
    const failed = !checking;
    root.append(el('p', failed ? 'status status--error' : 'status', status));
  }

  if (view.keyState === 'invalid' || view.keyState === 'no_credit' || view.keyState === 'unreachable') {
    const retry = el('button', undefined, 'Retry');
    retry.dataset.action = 'retry';
    retry.addEventListener('click', () => actions.retry());
    const replace = el('button', undefined, 'Replace key');
    replace.dataset.action = 'replace';
    replace.addEventListener('click', () => {
      input.value = '';
      input.focus();
      actions.replace();
    });
    const buttons = el('div', 'row');
    buttons.append(retry, replace);
    root.append(buttons);
  }
  return root;
}
