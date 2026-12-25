import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import { baseConfig } from '@bhaga/config/eslint.base';

export default [
  {
    ignores: [
      '.wrangler/**',
      'dev-dist/**',
      'playwright-report/**',
      'test-results/**',
      'src/routeTree.gen.ts',
    ],
  },
  { languageOptions: { globals: { ...globals.browser } } },
  ...baseConfig,
  reactHooks.configs.flat.recommended,
  {
    files: ['vite.config.ts', 'playwright.config.ts', 'e2e/**', 'worker.ts'],
    languageOptions: { globals: { ...globals.node } },
  },
];
