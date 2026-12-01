import { defineConfig } from 'tsdown';

/** Bundles the API with the internal @jb/* source packages; npm deps stay external. */
export default defineConfig({
  entry: ['src/server.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  noExternal: [/^@jb\//],
});
