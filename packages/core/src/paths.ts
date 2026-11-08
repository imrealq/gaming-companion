import os from 'node:os';
import path from 'node:path';

export type Game = 'dst';

/** GC_DATA_DIR, else the platform data dir (data-model.md). */
export function resolveDataDir(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): string {
  if (env.GC_DATA_DIR) return env.GC_DATA_DIR;
  if (platform === 'win32') {
    const base = env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local');
    return path.join(base, 'gaming-companion');
  }
  const base = env.XDG_DATA_HOME ?? path.join(os.homedir(), '.local', 'share');
  return path.join(base, 'gaming-companion');
}

export function dbPath(dataDir: string, game: Game): string {
  return path.join(dataDir, game, 'wiki.db');
}

export function stagingPath(dataDir: string, game: Game): string {
  return `${dbPath(dataDir, game)}.staging`;
}

export function lockPath(dataDir: string, game: Game): string {
  return path.join(dataDir, game, 'sync.lock');
}
