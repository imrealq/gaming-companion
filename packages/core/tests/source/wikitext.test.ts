import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseExclusivity, parseInfoboxPicture, wikitextToText } from '../../src/source/wikitext.js';

describe('wikitextToText', () => {
  it('turns template params into name: value lines', () => {
    const text = wikitextToText('{{Object Infobox\n|ingredient1 = [[Log]]\n|multiplier1 = 4\n}}\nBody');
    expect(text).toContain('ingredient1: Log');
    expect(text).toContain('multiplier1: 4');
    expect(text).toContain('Body');
  });

  it('unwraps links', () => {
    expect(wikitextToText('Made from [[Log|logs]] and [[Rope]]s.')).toBe('Made from logs and Ropes.');
  });

  it('removes file and category links, including nested links in captions', () => {
    const text = wikitextToText('A [[File:Boards.png|32px|link=Fuel]] B [[Image:X.png|thumb|A [[Log]] pile]] C [[Category:Items]]');
    expect(text).toBe('A B C');
  });

  it('strips tags, comments and bold/italic markup', () => {
    expect(wikitextToText('\'\'\'Boards\'\'\' are <b>flat</b><br/>and \'\'useful\'\'<!-- hidden -->.<ref>source</ref>'))
      .toBe('Boards are flat and useful.');
  });

  it('splits <tabber> tabs instead of leaving separators', () => {
    expect(wikitextToText('{{Infobox\n|recipe = <tabber>Normal=4 Logs|-|Woodie=2 Logs</tabber>\n}}'))
      .toBe('recipe: Normal=4 Logs\nWoodie=2 Logs');
  });

  it('decodes common HTML entities', () => {
    expect(wikitextToText('Cut Stone &times;4 &amp; Rope&nbsp;x2')).toBe('Cut Stone ×4 & Rope x2');
  });

  it('drops Quotes, Navbutton and navbox templates', () => {
    const text = wikitextToText([
      '{{Navbutton/Separation}}',
      '{{Quotes\n|wilson = Boards.\n|willow = They burn.\n}}',
      'Kept text.',
      '{{Refined Navbox}}',
      '{{Navbox|items=[[Log]]}}',
    ].join('\n'));
    expect(text).toBe('Kept text.');
  });

  it('renders inline templates as their values and keeps headings without icons', () => {
    const text = wikitextToText('== {{Pic32|Icon Tools}} Usage ==\n=={{pic|32|Blueprint}} Gallery ==\nDropped by {{pic|30|Crate}}.');
    expect(text).toBe('== Usage ==\n== Gallery ==\nDropped by Crate.');
  });

  it('drops Quote, Exclusivity, galleries and interlanguage links', () => {
    const text = wikitextToText([
      '{{Exclusivity|Don\'t Starve Together}}',
      '{{Quote|Why would anyone want to live down here?|Willow}}',
      'The Atrium.',
      '<gallery captionalign="center">\nA.jpg|Concept art\n</gallery>',
      '[[zh:中庭]]',
      '[[pt-br:Átrio]]',
    ].join('\n'));
    expect(text).toBe('The Atrium.');
  });
});

describe('parseExclusivity', () => {
  it('returns the game list', () => {
    expect(parseExclusivity('x {{Exclusivity|Don\'t Starve|Shipwrecked|Don\'t Starve Together}} y'))
      .toEqual(['Don\'t Starve', 'Shipwrecked', 'Don\'t Starve Together']);
    expect(parseExclusivity('{{exclusivity| Hamlet }}')).toEqual(['Hamlet']);
  });

  it('returns null without a marker', () => {
    expect(parseExclusivity('{{Object Infobox|a=b}} text')).toBeNull();
  });
});

describe('parseInfoboxPicture', () => {
  const fields = ['icon', 'image dst', 'image'] as const;
  const sample = (name: string) =>
    fs.readFileSync(new URL(`../fixtures/wikitext/infobox/${name}.txt`, import.meta.url), 'utf8');
  const parse = (wikitext: string) => parseInfoboxPicture(wikitext, fields);

  it.each([
    ['spear', 'icon', 'Spear.png'],
    ['spider', 'image', 'Spider Build.png'],
    ['wilson', 'image dst', 'Wilson Original Portrait.png'],
    ['cut-grass', 'icon', 'Cut Grass.png'],
    ['grass', 'image', 'Grass Tuft.png'],
    ['beefalo', 'image', 'Beefalo.png'],
    ['nested', 'icon', 'Rope.png'],
  ])('reads %s', (name, field, fileName) => {
    expect(parse(sample(name))).toEqual({ field, fileName });
  });

  it('returns null without an infobox', () => {
    expect(parse(sample('no-infobox'))).toBeNull();
  });

  it('normalizes the file name', () => {
    expect(parse('{{Object Infobox\n|image = File:Spider_Build.png\n}}')).toEqual({ field: 'image', fileName: 'Spider Build.png' });
    expect(parse('{{Object Infobox\n|icon = spear.png\n}}')).toEqual({ field: 'icon', fileName: 'Spear.png' });
    expect(parse('{{Object Infobox\n|icon = Image:Big   Log.PNG\n}}')).toEqual({ field: 'icon', fileName: 'Big Log.PNG' });
  });

  it('falls through invalid or empty values to the next field', () => {
    expect(parse('{{Object Infobox\n|icon = X.svg\n|image dst =\n|image = Y.png\n}}')).toEqual({ field: 'image', fileName: 'Y.png' });
    expect(parse('{{Object Infobox\n|icon = X.ogg\n|image = \n}}')).toBeNull();
  });

  it('ignores fields that are not listed', () => {
    expect(parse('{{Character Infobox\n|image ds = Wilson.png\n}}')).toBeNull();
  });
});
