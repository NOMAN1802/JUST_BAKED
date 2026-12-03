import { defineConfig } from 'tsdown';

/**
 * Bundles the API with the internal @jb/* source packages. Every npm package stays external,
 * including those that only the @jb/* packages depend on (pdfkit, exceljs, Prisma…): bundled,
 * they lose the data files they read at run time. The Docker image installs them (Dockerfile).
 */
export default defineConfig({
  entry: ['src/server.ts'],
  format: 'esm',
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  deps: { neverBundle: true, alwaysBundle: [/^@jb\//] },
});
