import base from '@jb/config/eslint/base';

/** reports only turns finished tables into files: no DB, HTTP or business rules. */
export default [
  ...base,
  {
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: ['@jb/db', '@jb/ui', '@prisma/*', 'express', 'react'] },
      ],
    },
  },
];
