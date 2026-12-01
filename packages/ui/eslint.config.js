import react from '@jb/config/eslint/react';

/** ui is presentational: no API, DB or domain imports. */
export default [
  ...react,
  {
    rules: {
      'no-restricted-imports': ['error', { patterns: ['@jb/db', '@jb/domain', '@reduxjs/*'] }],
    },
  },
];
