// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Vatsal Shah
// ESLint recommended rules plus a few strict checks. CI fails on any warning.
import js from '@eslint/js';

const nodeGlobals = {
  AbortController: 'readonly',
  AbortSignal: 'readonly',
  Buffer: 'readonly',
  TextDecoder: 'readonly',
  TextEncoder: 'readonly',
  URL: 'readonly',
  URLSearchParams: 'readonly',
  clearInterval: 'readonly',
  clearTimeout: 'readonly',
  console: 'readonly',
  crypto: 'readonly',
  fetch: 'readonly',
  performance: 'readonly',
  process: 'readonly',
  queueMicrotask: 'readonly',
  setInterval: 'readonly',
  setTimeout: 'readonly',
  structuredClone: 'readonly',
};

const browserGlobals = {
  document: 'readonly',
  IntersectionObserver: 'readonly',
  localStorage: 'readonly',
  navigator: 'readonly',
  window: 'readonly',
};

const strictRules = {
  eqeqeq: ['error', 'smart'],
  'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' }],
  'no-var': 'error',
  'prefer-const': 'error',
};

export default [
  {
    ignores: [
      'coverage/**',
      '.tmp-test2/**', // gitignored local scratch; not part of the repository
      'documents/html/**',
      'docs/proof/**',
      'examples/**',
      'fixtures/**',
      'node_modules/**',
      '.github/ci-tools/**',
      'artifacts/**',
    ],
  },
  js.configs.recommended,
  {
    files: ['**/*.mjs', '**/*.js'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: nodeGlobals,
    },
    rules: strictRules,
  },
  {
    files: ['**/*.cjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: {
        ...nodeGlobals,
        exports: 'writable',
        module: 'writable',
        require: 'readonly',
      },
    },
    rules: strictRules,
  },
  {
    files: ['documents/site/**/*.js', 'scripts/visual-browser.mjs'],
    languageOptions: {
      globals: {
        ...nodeGlobals,
        ...browserGlobals,
      },
    },
  },
];
