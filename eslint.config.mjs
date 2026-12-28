import js from '@eslint/js';
import ts from 'typescript-eslint';
import globals from 'globals';
import { defineConfig } from 'eslint/config';

export default defineConfig(
  { ignores: ['**/dist/**', '**/.next/**', '**/next-env.d.ts', '**/test-results/**'] },
  js.configs.recommended,
  { files: ['**/*.spec.mjs'], languageOptions: { globals: { document: 'readonly' } } },
  { files: ['**/*.{mjs,cjs}'], languageOptions: { globals: globals.node } },
  { files: ['**/*.{ts,tsx}'], extends: [ts.configs.recommended] },
);
