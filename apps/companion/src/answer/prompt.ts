import fs from 'node:fs';

/** Reads a versioned prompt; the first line must be `# version: <tag>`. */
export function loadPrompt(path: string): { text: string; version: string } {
  const text = fs.readFileSync(path, 'utf8');
  const match = /^# version:\s*(\S+)\s*$/m.exec(text.split('\n', 1)[0] ?? '');
  if (!match) throw new Error(`Prompt ${path} must start with a "# version: <tag>" line.`);
  return { text, version: match[1]! };
}
