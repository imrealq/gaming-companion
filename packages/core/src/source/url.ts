import { SOURCE_BASE_URL } from '../store/db.js';

/** `<base>/wiki/<title with _>` (data-model.md). Keeps `/` and `:` readable, as MediaWiki does. */
export function pageUrl(title: string): string {
  const path = encodeURIComponent(title.replaceAll(' ', '_')).replaceAll('%2F', '/').replaceAll('%3A', ':');
  return `${SOURCE_BASE_URL}/wiki/${path}`;
}
