import globals from 'globals';
import { baseConfig } from '@bhaga/config/eslint.base';

export default [{ languageOptions: { globals: { ...globals.node } } }, ...baseConfig];
