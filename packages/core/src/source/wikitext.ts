// Wikitext → plain text for search and page reading (research R3). Storage plumbing, not ranking.

/** Templates that add noise to search and produce no text. */
function isDropped(name: string): boolean {
  const n = name.toLowerCase();
  return n === 'quotes' || n === 'quote' || n === 'exclusivity'
    || n.startsWith('navbutton') || n.startsWith('navbox') || n.endsWith('navbox');
}

function renderTemplate(inner: string): string {
  const [rawName = '', ...params] = inner.split('|');
  const name = rawName.trim();
  if (isDropped(name)) return '';

  const named: string[] = [];
  const positional: string[] = [];
  for (const param of params) {
    const match = /^\s*([\w ]+?)\s*=([\s\S]*)$/.exec(param);
    if (match) {
      const value = match[2]!.trim();
      if (value) named.push(`${match[1]}: ${value}`);
    }
    else if (param.trim()) {
      positional.push(param.trim());
    }
  }
  if (named.length > 0) return `\n${[...positional, ...named].join('\n')}\n`;
  // Icon templates ({{pic|30|Crate}}): keep only the item name.
  if (/^pic\d*$/i.test(name)) return positional.at(-1) ?? '';
  return positional.join(' ');
}

function renderLink(inner: string): string {
  const parts = inner.split('|');
  const target = parts[0]!.trim();
  // File, category and interlanguage links (`[[zh:…]]`, `[[pt-br:…]]`) produce no text.
  if (/^:?(file|image|category|media|[a-z]{2,3}(-[a-z]+)?):/i.test(target)) return '';
  return (parts.length > 1 ? parts.at(-1)! : target).trim();
}

/** Expands the innermost `open … close` blocks first until none are left. */
function expandInnermost(text: string, pattern: RegExp, render: (inner: string) => string): string {
  let previous: string;
  do {
    previous = text;
    text = text.replace(pattern, (_, inner: string) => render(inner));
  } while (text !== previous);
  return text;
}

const ENTITIES: Record<string, string> = {
  'nbsp': ' ', 'times': '×', 'amp': '&', 'lt': '<', 'gt': '>', 'quot': '"', '#39': '\'',
};

export function wikitextToText(wikitext: string): string {
  let text = wikitext.replace(/<!--[\s\S]*?-->/g, '');
  text = text.replace(/<ref[^>]*\/>/gi, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>/gi, '');
  text = text.replace(/<gallery[^>]*>[\s\S]*?<\/gallery>/gi, '');
  text = text.replace(/\|-\|/g, '\n'); // <tabber> tab separators
  text = text.replace(/<br\s*\/?>/gi, ' ');
  // Icons in headings are decorative: `== {{Pic32|Prototype}} Tips ==`.
  text = text.replace(/^(=+.*=+)\s*$/gm, line => line.replace(/\{\{\s*pic[^{}]*\}\}/gi, ''));
  text = expandInnermost(text, /\[\[([^[\]]*)\]\]/g, renderLink);
  text = expandInnermost(text, /\{\{([^{}]*)\}\}/g, renderTemplate);
  text = text.replace(/\[https?:\/\/[^\s\]]+\s+([^\]]+)\]/g, '$1').replace(/\[https?:\/\/[^\s\]]+\]/g, '');
  text = text.replace(/<\/?[a-z][^>]*>/gi, '');
  text = text.replace(/'{2,}/g, '').replace(/__[A-Z]+__/g, '');
  text = text.replace(/&(nbsp|times|amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name]!);

  const lines: string[] = [];
  for (let line of text.split('\n')) {
    if (/^\s*(\{\||\|\}|\|-)/.test(line)) continue; // table structure
    line = line.replace(/^\s*[|!]\s*/, '').replace(/\s*(\|\||!!)\s*/g, ' | ');
    line = line.replace(/^[*#:;]+\s*/, '');
    line = line.replace(/[ \t]+/g, ' ').trim();
    const heading = /^(={2,6})\s*(.*?)\s*\1$/.exec(line);
    if (heading) line = `${heading[1]} ${heading[2]} ${heading[1]}`;
    lines.push(line);
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** The game list of `{{Exclusivity|…}}`, or null when the page has no marker. */
export function parseExclusivity(wikitext: string): string[] | null {
  const match = /\{\{\s*exclusivity\s*\|([^{}]*)\}\}/i.exec(wikitext);
  if (!match) return null;
  return match[1]!.split('|').map(s => s.trim()).filter(Boolean);
}
