import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acquireLock, LockHeldError } from '../../src/sync/lock.js';

let dir: string;
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

function lockFile(): string {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-lock-'));
  return path.join(dir, 'sync.lock');
}

describe('sync lock', () => {
  it('refuses a second acquire while the PID is alive', () => {
    const file = lockFile();
    const lock = acquireLock(file);
    expect(() => acquireLock(file)).toThrow(LockHeldError);
    expect(() => acquireLock(file)).toThrow(`Another sync is running (pid ${process.pid})`);
    lock.release();
  });

  it('replaces a stale lock with a warning', () => {
    const file = lockFile();
    const dead = spawnSync(process.execPath, ['-e', '0']).pid;
    fs.writeFileSync(file, JSON.stringify({ pid: dead, startedAt: '2026-01-01T00:00:00Z' }));
    const warn = vi.fn();
    const lock = acquireLock(file, { warn });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining(`stale sync lock (pid ${dead})`));
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toMatchObject({ pid: process.pid });
    lock.release();
  });

  it('release removes the file', () => {
    const file = lockFile();
    acquireLock(file).release();
    expect(fs.existsSync(file)).toBe(false);
  });
});
