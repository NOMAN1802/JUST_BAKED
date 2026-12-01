import react from '@jb/config/eslint/react';

export default [
  ...react,
  {
    rules: {
      'no-restricted-imports': ['error', { patterns: ['@jb/db', '@jb/domain', '@prisma/*'] }],
    },
  },
];
