import js from '@eslint/js';
import react from 'eslint-plugin-react';
import reactHooks from 'eslint-plugin-react-hooks';
import jsxA11y from 'eslint-plugin-jsx-a11y';
import importX from 'eslint-plugin-import-x';
import prettierPlugin from 'eslint-plugin-prettier';
import prettierConfig from 'eslint-config-prettier';
import globals from 'globals';

export default [
  { files: ['**/*.{js,jsx}'] },
  js.configs.recommended,
  react.configs.flat.recommended,
  react.configs.flat['jsx-runtime'],
  {
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs['recommended-latest'].rules,
    },
  },
  jsxA11y.flatConfigs.recommended,
  importX.flatConfigs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    settings: {
      react: { version: 'detect' },
      'import-x/extensions': ['.js', '.jsx'],
      'import-x/resolver': {
        node: {
          extensions: ['.js', '.jsx'],
        },
      },
    },
    plugins: {
      prettier: prettierPlugin,
    },
    rules: {
      'prettier/prettier': 'warn',
      'react/prop-types': 'off',
      // styled-components' default export is also named `styled` in its
      // type declarations, which this rule can't tell apart from a real
      // name/default mismatch — every `import styled from "styled-components"`
      // in this codebase trips it, all false positives.
      'import-x/no-named-as-default': 'off',
      // Most instances of this in the codebase are Firestore onSnapshot
      // listener callbacks inside useEffect (subscribing to an external
      // store) — the exact case this rule's own docs call out as valid,
      // but it can't tell that apart from a synchronous setState call.
      // Downgraded to warn so it doesn't block lint; the few genuine
      // prop-to-state-sync cases it also catches are fixed at the call site.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  prettierConfig,
  {
    ignores: ['dist/**', 'dev-dist/**', 'node_modules/**'],
  },
];
