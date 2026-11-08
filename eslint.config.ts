import js from '@eslint/js';
import stylistic from '@stylistic/eslint-plugin';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

const evalOnlyImports = ['openevals', '@langchain/classic', '@langchain/community'].map(name => ({
  name,
  message: 'Only apps/companion/eval/ may import evaluation packages.',
}));

export default defineConfig(
  globalIgnores(['dist/', '.worktree/', 'apps/companion/dist/', 'apps/companion/release/']),
  {
    files: ['**/*.{ts,tsx,mts,cts}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommendedTypeChecked,
      stylistic.configs.customize({ quotes: 'single', semi: true, indent: 2 }),
    ],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  // Constitution VI: evaluation-only packages stay in apps/companion/eval/.
  {
    files: ['apps/companion/**/*.ts'],
    ignores: ['apps/companion/eval/**'],
    rules: { 'no-restricted-imports': ['error', { paths: evalOnlyImports }] },
  },
  // The answer loop and model seam run in plain Node (eval harness, tests), so no Electron.
  {
    files: ['apps/companion/src/answer/**/*.ts', 'apps/companion/src/model/**/*.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        paths: [...evalOnlyImports, { name: 'electron', message: 'src/answer and src/model must not import Electron.' }],
      }],
    },
  },
  {
    // stdout is reserved for MCP protocol messages (003 research R1).
    files: ['apps/mcp/src/**'],
    rules: {
      'no-console': ['error', { allow: ['error'] }],
    },
  },
);
