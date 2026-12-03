import { defineConfig } from 'tsdown';

export default defineConfig({
  entry: ['src/index.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  // Every npm package stays external (see apps/api/tsdown.config.ts).
  deps: { neverBundle: true, alwaysBundle: [/^@jb\//] },
});
