import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import { defineConfig, globalIgnores } from 'eslint/config';

// The layers of docs/ARCHITECTURE.md#layers, enforced. Type-only imports are always allowed.
const supabaseOnlyInData = {
  group: ['@/lib/supabase'],
  allowTypeImports: true,
  message: 'Only src/data and src/auth talk to Supabase. Use or add a hook in src/data (docs/ARCHITECTURE.md#layers).',
};
const libStaysPlain = {
  group: [
    '@/data/*',
    '@/auth/*',
    '@/hooks/*',
    '@/components/*',
    '@/pages/*',
    'react',
    'react-dom',
    'react-dom/*',
    'react-router',
    'react-router/*',
    '@tanstack/*',
  ],
  allowTypeImports: true,
  message: 'src/lib holds plain functions: no React, no data access. App types come from @/data/types (docs/ARCHITECTURE.md#layers).',
};
const noScreensBelow = {
  group: ['@/pages/*'],
  allowTypeImports: true,
  message: 'Only the router imports screens. Move shared parts to src/components (docs/ARCHITECTURE.md#layers).',
};
const dataHasNoUi = {
  group: ['@/components/*', '@/auth/*', '@/hooks/*'],
  allowTypeImports: true,
  message: 'src/data reads and writes data only; UI belongs in components and pages (docs/ARCHITECTURE.md#layers).',
};
const layers = (...patterns) => ({ '@typescript-eslint/no-restricted-imports': ['error', { patterns }] });

export default defineConfig([
  // database.types.ts is generated (npm run db:types); never edit or lint it by hand.
  globalIgnores(['dist', 'coverage', 'node_modules', 'src/lib/database.types.ts', 'tests/browser/.output']),
  {
    files: ['src/**/*.{ts,tsx}'],
    extends: [js.configs.recommended, tseslint.configs.recommended, reactHooks.configs.flat['recommended-latest'], reactRefresh.configs.vite],
    languageOptions: { ecmaVersion: 2023, globals: globals.browser },
    rules: {
      ...layers(supabaseOnlyInData, noScreensBelow),
      // A file this long does several jobs: split it by section, as pages/workout and pages/progress do.
      'max-lines': ['error', { max: 450, skipBlankLines: true, skipComments: true }],
    },
  },
  { files: ['src/pages/**/*.{ts,tsx}', 'src/router.tsx', 'src/main.tsx'], rules: layers(supabaseOnlyInData) },
  { files: ['src/data/**/*.{ts,tsx}'], rules: layers(dataHasNoUi, noScreensBelow) },
  { files: ['src/auth/**/*.{ts,tsx}'], rules: layers(noScreensBelow) },
  { files: ['src/lib/**/*.{ts,tsx}'], rules: layers(libStaysPlain, supabaseOnlyInData) },
  { files: ['src/**/*.test.{ts,tsx}', 'src/test/**'], rules: { 'max-lines': 'off', '@typescript-eslint/no-restricted-imports': 'off' } },
  {
    files: ['tests/**/*.ts', '*.config.ts'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    languageOptions: { ecmaVersion: 2023, globals: globals.node },
  },
  {
    files: ['scripts/**/*.mjs', '*.config.js'],
    extends: [js.configs.recommended],
    languageOptions: { ecmaVersion: 2023, globals: globals.node },
  },
  {
    // Node scripts that also pass callbacks to the browser (page.evaluate).
    files: ['tests/browser/**/*.mjs'],
    extends: [js.configs.recommended],
    languageOptions: { ecmaVersion: 2023, globals: { ...globals.node, ...globals.browser } },
  },
]);
