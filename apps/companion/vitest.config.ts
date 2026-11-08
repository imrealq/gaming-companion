import { defineConfig } from 'vitest/config';

const shared = { setupFiles: ['tests/setup.ts'] };

export default defineConfig({
  test: {
    projects: [
      { test: { ...shared, name: 'node', environment: 'node', include: ['tests/**/*.test.ts'], exclude: ['tests/renderer/**'] } },
      { test: { ...shared, name: 'renderer', environment: 'happy-dom', include: ['tests/renderer/**/*.test.ts'] } },
    ],
  },
});
