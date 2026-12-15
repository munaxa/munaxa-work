// Bundles the connector and its packages into one CommonJS file, dist/connector.cjs, which
// Node's single executable feature then puts inside node.exe (see scripts/make-exe.mjs).
import { readFileSync } from 'node:fs';

import { build } from 'esbuild';

const version =
  process.env.CONNECTOR_VERSION ?? JSON.parse(readFileSync('package.json', 'utf8')).version;
if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) throw new Error(`Bad version ${version}`);

await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/connector.cjs',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  minify: false,
  sourcemap: false,
  legalComments: 'external',
  // Native or optional add-ons the connector never uses.
  external: ['pg-native', 'cardinal'],
  define: { __CONNECTOR_VERSION__: JSON.stringify(version) },
  logLevel: 'warning',
});
process.stdout.write(`dist/connector.cjs ${version} written\n`);
