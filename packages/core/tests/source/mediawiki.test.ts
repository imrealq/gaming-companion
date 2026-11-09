import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MediaWikiSource } from '../../src/source/mediawiki.js';
import { WikiSourceError } from '../../src/source/wiki-source.js';

function fixture(name: string): unknown {
  return JSON.parse(fs.readFileSync(new URL(`../fixtures/mediawiki/${name}`, import.meta.url), 'utf8'));
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}

function errorResponse(name: string): Response {
  const { status, headers, body } = fixture(name) as { status: number; headers: Record<string, string>; body: string };
  return new Response(body, { status, headers });
}

interface Call { url: URL; headers: Headers }

function source(handler: (url: URL, n: number) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const sleeps: number[] = [];
  const fetchFn = (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    calls.push({ url, headers: new Headers(init?.headers) });
    return Promise.resolve(handler(url, calls.length));
  };
  const wiki = new MediaWikiSource({
    fetch: fetchFn,
    sleep: (ms) => {
      sleeps.push(ms);
      return Promise.resolve();
    },
  });
  return { wiki, calls, sleeps };
}

const revisions = () => json(fixture('revisions-batch.json'));

describe('MediaWikiSource.listPages', () => {
  it('follows continuation and maps redirects to their target', async () => {
    const { wiki, calls } = source(url =>
      json(fixture(url.searchParams.get('gapcontinue') === 'Deerclops' ? 'allpages-2.json' : 'allpages-1.json')));
    const pages = await wiki.listPages();

    expect(calls).toHaveLength(2);
    const first = calls[0]!.url.searchParams;
    expect(Object.fromEntries(first)).toMatchObject({
      action: 'query', generator: 'allpages', gapnamespace: '0', gaplimit: '500', formatversion: '2',
    });
    expect(first.get('prop')).toContain('info');
    expect(pages).toHaveLength(8);
    expect(pages.find(p => p.title === 'Board')).toEqual({
      pageId: 141129, title: 'Board', lastRevId: 314208, length: 20, isRedirect: true, redirectTarget: 'Boards',
    });
    expect(pages.find(p => p.title === 'Deerclops/DST')).toEqual({
      pageId: 223896, title: 'Deerclops/DST', lastRevId: 574410, length: 25004, isRedirect: false,
    });
  });

  it('merges redirects of the same page across continuation', async () => {
    const { wiki } = source((url) => {
      if (!url.searchParams.has('rdcontinue')) {
        return json({
          continue: { rdcontinue: '159562|2', continue: '||' },
          query: { pages: [
            { pageid: 159562, title: 'Boards', lastrevid: 1, length: 9, redirects: [{ pageid: 1, title: 'Board' }] },
            { pageid: 1, title: 'Board', lastrevid: 1, length: 9, redirect: true },
            { pageid: 2, title: 'Planks', lastrevid: 1, length: 9, redirect: true },
          ] },
        });
      }
      return json({ query: { pages: [
        { pageid: 159562, title: 'Boards', lastrevid: 1, length: 9, redirects: [{ pageid: 2, title: 'Planks' }] },
        { pageid: 1, title: 'Board', lastrevid: 1, length: 9, redirect: true },
        { pageid: 2, title: 'Planks', lastrevid: 1, length: 9, redirect: true },
      ] } });
    });
    const pages = await wiki.listPages();
    expect(pages).toHaveLength(3);
    expect(pages.find(p => p.title === 'Planks')?.redirectTarget).toBe('Boards');
  });
});

describe('MediaWikiSource.fetchPages', () => {
  it('fetches revisions in batches of 50 page IDs and maps content', async () => {
    const { wiki, calls } = source(revisions);
    const ids = Array.from({ length: 120 }, (_, i) => i + 1);
    const pages = await wiki.fetchPages(ids);

    expect(calls.map(c => c.url.searchParams.get('pageids')!.split('|').length)).toEqual([50, 50, 20]);
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toMatchObject({
      prop: 'revisions', rvprop: 'ids|timestamp|content', rvslots: 'main', formatversion: '2',
    });
    const boards = pages.find(p => p.title === 'Boards');
    expect(boards).toMatchObject({
      pageId: 159562, revisionId: 576033, revisionTime: '2026-10-30T03:50:31Z',
      url: 'https://dontstarve.wiki.gg/wiki/Boards',
    });
    expect(boards?.wikitext).toContain('{{Exclusivity|');
    expect(pages.some(p => p.title === 'Gone Page')).toBe(false);
  });

  it('sends a descriptive User-Agent', async () => {
    const { wiki, calls } = source(revisions);
    await wiki.fetchPages([1]);
    expect(calls[0]!.headers.get('user-agent')).toMatch(/^gaming-companion-v2\/\d+\.\d+\.\d+$/);
  });

  it('honors Retry-After on 429, then succeeds', async () => {
    const { wiki, sleeps } = source((_, n) => (n === 1 ? errorResponse('error-429.json') : revisions()));
    await expect(wiki.fetchPages([1])).resolves.toHaveLength(2);
    expect(sleeps).toEqual([2000]);
  });

  it('retries 5xx and network errors with exponential backoff', async () => {
    const { wiki, sleeps } = source((_, n) => {
      if (n === 1) throw new TypeError('fetch failed');
      return n < 4 ? errorResponse('error-500.json') : revisions();
    });
    await wiki.fetchPages([1]);
    expect(sleeps).toEqual([1000, 2000, 4000]);
  });

  it('gives up after 8 attempts with a WikiSourceError, capping the delay at 30 s', async () => {
    const { wiki, calls, sleeps } = source(() => errorResponse('error-500.json'));
    const error = await wiki.fetchPages([1]).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(WikiSourceError);
    expect((error as Error).message).toBe('HTTP 500 after 8 attempts');
    expect(calls).toHaveLength(8);
    expect(sleeps).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
  });

  it('does not retry other 4xx errors', async () => {
    const { wiki, calls } = source(() => new Response('nope', { status: 403 }));
    await expect(wiki.fetchPages([1])).rejects.toThrow('HTTP 403');
    expect(calls).toHaveLength(1);
  });

  it('keeps at most 4 requests in flight', async () => {
    let inFlight = 0;
    let maxInFlight = 0;
    const { wiki } = source(async () => {
      inFlight++;
      maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise(resolve => setTimeout(resolve, 5));
      inFlight--;
      return revisions();
    });
    await wiki.fetchPages(Array.from({ length: 500 }, (_, i) => i + 1));
    expect(maxInFlight).toBe(4);
  });
});

describe('MediaWikiSource as PictureSource', () => {
  const bytes = () => fs.readFileSync(new URL('../fixtures/mediawiki/thumb-spear.png', import.meta.url));
  const imageinfo = () => json(fixture('imageinfo-batch.json'));

  it('fetches file info for up to 50 names in one request and leaves missing files out', async () => {
    const { wiki, calls } = source(imageinfo);
    const infos = await wiki.fetchFileInfo(['Spear.png', 'Spider_Build.png', 'Nope.png']);

    expect(calls).toHaveLength(1);
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toMatchObject({
      prop: 'imageinfo', iiprop: 'url|size|mime|sha1|timestamp', iiurlwidth: '128',
      titles: 'File:Spear.png|File:Spider_Build.png|File:Nope.png', formatversion: '2',
    });
    expect(infos.map(i => i.fileName).sort()).toEqual(
      ['Cut Grass.png', 'Spear.png', 'Spider Build.png', 'Twigs.png', 'Wilson Original Portrait.png'],
    );
    expect(infos.find(i => i.fileName === 'Spider Build.png')).toEqual({
      fileName: 'Spider Build.png',
      url: 'https://dontstarve.wiki.gg/images/Spider_Build.png?cdf821',
      thumbUrl: 'https://dontstarve.wiki.gg/images/thumb/Spider_Build.png/128px-Spider_Build.png?cdf821',
      descriptionUrl: 'https://dontstarve.wiki.gg/wiki/File:Spider_Build.png',
      width: 331, height: 162, thumbWidth: 128, thumbHeight: 63,
      mime: 'image/png', sha1: 'cdf821d247320589c18f4af29dd457a23a0ce942', uploadedAt: '2023-07-28T04:06:15Z',
    });
  });

  it('rejects more than 50 names', async () => {
    const { wiki } = source(imageinfo);
    await expect(wiki.fetchFileInfo(Array.from({ length: 51 }, (_, i) => `F${i}.png`))).rejects.toThrow();
  });

  it('downloads a thumbnail with the same User-Agent and retries 5xx', async () => {
    const { wiki, calls, sleeps } = source((_, n) => (n === 1 ? errorResponse('error-500.json') : new Response(bytes())));
    const data = await wiki.fetchThumbnail('https://dontstarve.wiki.gg/images/Spear.png?63081f');
    expect(Buffer.from(data).equals(bytes())).toBe(true);
    expect(calls[1]!.url.href).toBe('https://dontstarve.wiki.gg/images/Spear.png?63081f');
    expect(calls[1]!.headers.get('user-agent')).toMatch(/^gaming-companion-v2\//);
    expect(sleeps).toEqual([1000]);
  });

  it('throws WikiSourceError when a thumbnail keeps failing', async () => {
    const { wiki } = source(() => new Response('nope', { status: 404 }));
    await expect(wiki.fetchThumbnail('https://dontstarve.wiki.gg/images/X.png')).rejects.toBeInstanceOf(WikiSourceError);
  });
});
