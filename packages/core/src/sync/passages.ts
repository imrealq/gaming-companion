import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';

export interface SplitPassage {
  section: string; // section path, e.g. "Usage > Crafting", or "" for the lead
  text: string; // ≤ 1,200 characters
}

/** Text sent to the embedder: the passage with its page title and section path. */
export function embeddingText(title: string, section: string, text: string): string {
  return `${section ? `${title} > ${section}` : title}\n\n${text}`;
}

const splitter = new RecursiveCharacterTextSplitter({ chunkSize: 1200, chunkOverlap: 150 });

/** Splits converted page text on `==` headings, then splits long sections (research R3). */
export async function splitPassages(text: string): Promise<SplitPassage[]> {
  const sections: { path: string; lines: string[] }[] = [{ path: '', lines: [] }];
  const stack: string[] = [];
  for (const line of text.split('\n')) {
    const heading = /^(={2,6}) (.*) \1$/.exec(line);
    if (heading) {
      const level = heading[1]!.length - 1; // "==" is level 1
      stack.length = Math.min(stack.length, level - 1);
      stack.push(heading[2]!);
      sections.push({ path: stack.join(' > '), lines: [] });
    }
    else {
      sections.at(-1)!.lines.push(line);
    }
  }

  const passages: SplitPassage[] = [];
  for (const section of sections) {
    const body = section.lines.join('\n').trim();
    if (!body) continue;
    for (const chunk of await splitter.splitText(body)) passages.push({ section: section.path, text: chunk });
  }
  return passages;
}
