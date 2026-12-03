import base from '@jb/config/eslint/base';

export default [...base, { ignores: ['playwright-report/**', 'test-results/**'] }];
