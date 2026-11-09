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

const PICTURE_EXTENSIONS = /\.(png|jpe?g|webp|gif)$/i;

/** The body of the first `{{… Infobox …}}` template, without the braces, or null. */
function firstInfobox(wikitext: string): string | null {
  const start = /\{\{\s*[^{}|]*Infobox\s*(?=[|}])/i.exec(wikitext);
  if (!start) return null;
  let depth = 0;
  for (let i = start.index; i < wikitext.length - 1; i++) {
    const pair = wikitext.slice(i, i + 2);
    if (pair === '{{') {
      depth++;
      i++;
    }
    else if (pair === '}}') {
      depth--;
      i++;
      if (depth === 0) return wikitext.slice(start.index + 2, i - 1);
    }
  }
  return null;
}

/** Splits template params on `|` outside `{{ }}`, `[[ ]]` and `<gallery>`. */
function splitParams(body: string): string[] {
  const params: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < body.length; i++) {
    const rest = body.slice(i);
    const open = /^(\{\{|\[\[|<gallery[^>]*>)/i.exec(rest);
    const close = /^(\}\}|\]\]|<\/gallery>)/i.exec(rest);
    const token = open?.[0] ?? close?.[0];
    if (token) {
      depth += open ? 1 : -1;
      current += token;
      i += token.length - 1;
    }
    else if (body[i] === '|' && depth === 0) {
      params.push(current);
      current = '';
    }
    else {
      current += body[i];
    }
  }
  params.push(current);
  return params;
}

/** `X.png`, `File:X.png`, `[[File:X.png|…]]` or the first `<gallery>` line → normalized name. */
function pictureFile(value: string): string | null {
  let v = value.trim();
  const gallery = /^<gallery[^>]*>([\s\S]*?)<\/gallery>/i.exec(v);
  if (gallery) v = gallery[1]!.split('\n').map(l => l.trim()).find(Boolean) ?? '';
  const link = /^\[\[([^\]]*)\]\]$/.exec(v);
  if (link) v = link[1]!;
  v = v.split('|')[0]!.replace(/^(file|image):/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  if (!PICTURE_EXTENSIONS.test(v)) return null;
  return v.charAt(0).toUpperCase() + v.slice(1);
}

/** Spec 006 research R2: the picture of the first infobox, by field order, or null. */
export function parseInfoboxPicture<F extends string>(
  wikitext: string,
  fields: readonly F[],
): { field: F; fileName: string } | null {
  const body = firstInfobox(wikitext);
  if (body === null) return null;
  const values = new Map<string, string>();
  for (const param of splitParams(body).slice(1)) {
    const eq = param.indexOf('=');
    if (eq === -1) continue;
    const name = param.slice(0, eq).trim().toLowerCase().replace(/\s+/g, ' ');
    if (!values.has(name)) values.set(name, param.slice(eq + 1));
  }
  for (const field of fields) {
    const value = values.get(field);
    const fileName = value === undefined ? null : pictureFile(value);
    if (fileName) return { field, fileName };
  }
  return null;
}

/** The game list of `{{Exclusivity|…}}`, or null when the page has no marker. */
export function parseExclusivity(wikitext: string): string[] | null {
  const match = /\{\{\s*exclusivity\s*\|([^{}]*)\}\}/i.exec(wikitext);
  if (!match) return null;
  return match[1]!.split('|').map(s => s.trim()).filter(Boolean);
}
