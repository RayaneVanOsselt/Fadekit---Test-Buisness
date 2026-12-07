// ESLint flat config — vanilla JS, browser (src/assets/js), Node (scripts, tests), Worker (worker/).
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'build/**', 'node_modules/**', 'content/premium/**', 'test-results/**', 'playwright-report/**', '.wrangler/**'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 2024, sourceType: 'module' },
    rules: {
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
      'no-console': 'off',
      eqeqeq: ['error', 'smart'],
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-eval': 'error',
    },
  },
  { files: ['src/assets/js/**/*.js'], languageOptions: { globals: { ...globals.browser } } },
  { files: ['scripts/**/*.mjs', 'tests/**/*.{js,mjs}', 'templates/**/*.mjs', 'src/config/**/*.mjs', 'src/i18n/**/*.mjs', 'shared/**/*.js', '*.config.{js,mjs}', 'eslint.config.js'], languageOptions: { globals: { ...globals.node } } },
  { files: ['tests/e2e/**/*.{js,mjs}'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
  { files: ['worker/**/*.js'], languageOptions: { globals: { ...globals.serviceworker, ...globals.es2024 } } },
  { files: ['integrations/apps-script/**/*.gs'], languageOptions: { sourceType: 'script' } },
];
