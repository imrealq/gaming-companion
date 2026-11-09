// Spec 006, data-model.md: Picture fields. `null` means the game has no pictures.
import type { Game } from './paths.js';

export type PictureField = 'icon' | 'image dst' | 'image';

export const PICTURE_FIELDS: Record<Game, readonly PictureField[] | null> = {
  dst: ['icon', 'image dst', 'image'],
};
