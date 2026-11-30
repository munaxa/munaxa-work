import { defineConfig } from 'vitest/config';

/** Renders the redesigned employee home to static HTML for screenshots. Not part of the suite. */
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: { include: ['preview/**/*.preview.tsx'] },
});
