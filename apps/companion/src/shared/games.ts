// data-model.md, Game. The first entry is the default.
export interface GameOption {
  id: string;
  name: string;
}

export const GAMES: readonly GameOption[] = [{ id: 'dst', name: 'Don\'t Starve Together' }];

/** The game with this id, else the default (FR-004). */
export function resolveGame(value: string | undefined): GameOption {
  return GAMES.find(g => g.id === value) ?? GAMES[0]!;
}
