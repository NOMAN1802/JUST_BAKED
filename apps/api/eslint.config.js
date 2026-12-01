import base from '@jb/config/eslint/base';

export default [
  ...base,
  {
    rules: {
      'no-restricted-imports': ['error', { patterns: ['@jb/ui', 'react'] }],
    },
  },
];
