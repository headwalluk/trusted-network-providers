import javascript from '@eslint/js';
import house from './tools/eslint-plugin-house/index.js';

const NODE_GLOBALS = Object.fromEntries(
  [
    'AbortController',
    'URL',
    'Request',
    'Response',
    'global',
    'Buffer',
    'clearInterval',
    'clearTimeout',
    'console',
    'fetch',
    'performance',
    'process',
    'structuredClone',
    'setInterval',
    'setTimeout',
  ].map((name) => [name, 'readonly'])
);

const JEST_GLOBALS = Object.fromEntries(
  ['afterAll', 'afterEach', 'beforeAll', 'beforeEach', 'describe', 'expect', 'it', 'jest', 'test'].map((name) => [
    name,
    'readonly',
  ])
);

export default [
  { ignores: ['node_modules/', 'coverage/', 'types/', 'src/assets/', '.hisp/'] },
  javascript.configs.recommended,
  {
    files: ['**/*.js', '**/*.mjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: NODE_GLOBALS,
    },
    plugins: { house },
    // Whitespace, quotes, semicolons and trailing commas are Prettier's (npm run format:check).
    rules: {
      'id-length': ['error', { min: 2, properties: 'never' }],
      'no-empty': ['error', { allowEmptyCatch: false }],
      'house/no-swallowed-catch': 'error',
      'house/no-return-in-loop': 'error',
      'house/no-foreach-return': 'error',
      'no-restricted-properties': [
        'error',
        {
          object: 'process',
          property: 'env',
          message: 'This library takes no environment configuration; pass settings through the API.',
        },
      ],
      'no-unused-vars': ['error', { argsIgnorePattern: '^unused' }],
      'prefer-const': 'error',
      'no-var': 'error',
      eqeqeq: ['error', 'smart'],
      curly: ['error', 'all'],
      'prefer-arrow-callback': 'error',
    },
  },
  {
    files: ['test/**/*.js'],
    languageOptions: { globals: JEST_GLOBALS },
  },
];
