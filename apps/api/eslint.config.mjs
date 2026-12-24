import globals from 'globals';
import { baseConfig } from '@bhaga/config/eslint.base';

export default [
  // .wrangler holds wrangler dev / vitest-plugin bundles and local D1 state.
  { ignores: ['.wrangler/**'] },
  { languageOptions: { globals: { ...globals.node } } },
  ...baseConfig,
];
