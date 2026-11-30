import { defineConfig } from 'vitest/config';

/** Renders the redesigned screens to static HTML for screenshots. Not part of the test suite. */
export default defineConfig({
  esbuild: { jsx: 'automatic' },
  test: {
    include: ['preview/**/*.preview.tsx'],
    setupFiles: ['./src/test/setup.ts'],
  },
});
