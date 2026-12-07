// ESLint flat config — vanilla JS: browser (src/assets/js), Node (scripts, tests),
// Google Apps Script (integrations/apps-script).
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/**', 'build/**', 'node_modules/**', 'content/premium/**', 'test-results/**', 'playwright-report/**'] },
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
  {
    files: ['integrations/apps-script/**/*.js'],
    languageOptions: {
      sourceType: 'script',
      globals: { ...globals.es2024, SpreadsheetApp: 'readonly', PropertiesService: 'readonly', MailApp: 'readonly', LockService: 'readonly', CacheService: 'readonly', ContentService: 'readonly', Utilities: 'readonly', Logger: 'readonly', console: 'readonly' },
    },
    // Apps Script entry points (Web App, menu items) are called by name from Google's runtime.
    rules: { 'no-unused-vars': ['error', { varsIgnorePattern: '^(doGet|doPost|onOpen|setup|menu[A-Z]\\w*)$', argsIgnorePattern: '^_', caughtErrors: 'none' }] },
  },
];
