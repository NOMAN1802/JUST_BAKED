import base from '@jb/config/eslint/base';

/** domain is pure: no DB, HTTP or UI imports (NFR-11). */
export default [
  ...base,
  {
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: ['@jb/db', '@jb/ui', '@prisma/*', 'express', 'react'],
        },
      ],
    },
  },
];
