import fs from 'node:fs';

export class LockHeldError extends Error {
  readonly pid: number;

  constructor(pid: number) {
    super(`Another sync is running (pid ${pid})`);
    this.name = 'LockHeldError';
    this.pid = pid;
  }
}

export interface SyncLock {
  release(): void;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  }
  catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Creates `path` exclusively with this PID (research R7). A lock left by a dead PID is replaced. */
export function acquireLock(path: string, options: { warn?: (message: string) => void } = {}): SyncLock {
  const warn = options.warn ?? ((message: string) => console.warn(message));
  const content = JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() });
  try {
    fs.writeFileSync(path, content, { flag: 'wx' });
  }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    let pid = 0;
    try {
      pid = Number((JSON.parse(fs.readFileSync(path, 'utf8')) as { pid?: unknown }).pid) || 0;
    }
    catch {
      // An unreadable lock is treated as stale.
    }
    if (pid > 0 && isAlive(pid)) throw new LockHeldError(pid);
    warn(`Replacing stale sync lock (pid ${pid}).`);
    fs.rmSync(path, { force: true });
    fs.writeFileSync(path, content, { flag: 'wx' });
  }
  return { release: () => fs.rmSync(path, { force: true }) };
}
