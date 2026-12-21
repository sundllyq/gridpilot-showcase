import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  { files: ['assets/*.js'], languageOptions: {sourceType: 'script', globals: globals.browser} },
  { files: ['tests/*.cjs'], languageOptions: {globals: globals.node} },
];
