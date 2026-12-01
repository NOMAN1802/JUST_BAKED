import base from '@jb/config/eslint/base';

/** contracts is the leaf package: its source imports no other @jb/* package. */
export default [
  ...base,
  {
    files: ['src/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: ['@jb/*'] }],
    },
  },
];
