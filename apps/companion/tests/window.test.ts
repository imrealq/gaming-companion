import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cursor = { x: 0, y: 0 };
vi.mock('electron', () => ({
  BrowserWindow: class {},
  screen: { getCursorScreenPoint: () => cursor },
}));

const { hideOverlay, isOnCard, pinOverlay, unpinOverlay } = await import('../src/main/window.js');

function fakeWindow() {
  return {
    setIgnoreMouseEvents: vi.fn(), blur: vi.fn(), focus: vi.fn(), hide: vi.fn(),
    getBounds: () => ({ x: 100, y: 50, width: 800, height: 600 }),
  };
}
type Win = Parameters<typeof pinOverlay>[0];
const card = { x: 10, y: 20, width: 300, height: 200 };

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('isOnCard', () => {
  it('uses the window position as the origin of the card rect', () => {
    expect(isOnCard({ x: 110, y: 70 }, { x: 100, y: 50 }, card)).toBe(true);
    expect(isOnCard({ x: 409, y: 269 }, { x: 100, y: 50 }, card)).toBe(true);
    expect(isOnCard({ x: 410, y: 70 }, { x: 100, y: 50 }, card)).toBe(false);
    expect(isOnCard({ x: 15, y: 25 }, { x: 100, y: 50 }, card)).toBe(false);
  });
});

describe('pinOverlay (FR-003 on Linux, where forward: true does nothing)', () => {
  it('turns click-through off only while the cursor is on the card', () => {
    const win = fakeWindow();
    Object.assign(cursor, { x: 0, y: 0 });
    pinOverlay(win as unknown as Win, card);
    expect(win.setIgnoreMouseEvents).toHaveBeenLastCalledWith(true, { forward: true });

    Object.assign(cursor, { x: 150, y: 100 });
    vi.advanceTimersByTime(60);
    expect(win.setIgnoreMouseEvents).toHaveBeenLastCalledWith(false, { forward: true });

    const calls = win.setIgnoreMouseEvents.mock.calls.length;
    vi.advanceTimersByTime(200); // no change, no extra calls
    expect(win.setIgnoreMouseEvents.mock.calls.length).toBe(calls);

    Object.assign(cursor, { x: 900, y: 100 });
    vi.advanceTimersByTime(60);
    expect(win.setIgnoreMouseEvents).toHaveBeenLastCalledWith(true, { forward: true });
  });

  it('stops polling after unpin and after hide', () => {
    for (const stop of [unpinOverlay, hideOverlay]) {
      const win = fakeWindow();
      pinOverlay(win as unknown as Win, card);
      stop(win as unknown as Win);
      const calls = win.setIgnoreMouseEvents.mock.calls.length;
      Object.assign(cursor, { x: 150, y: 100 });
      vi.advanceTimersByTime(200);
      expect(win.setIgnoreMouseEvents.mock.calls.length).toBe(calls);
    }
  });
});
