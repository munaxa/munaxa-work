// Bundles the connector and its packages into one CommonJS file, dist/connector.cjs, which
// Node's single executable feature then puts inside node.exe (see scripts/make-exe.mjs).
//
// The bundle is minified and then obfuscated, so the code inside the shipped .exe is not
// readable JavaScript. A competitor who extracts it from the .exe sees mangled names and
// encoded strings, not our source (owner, 23 Dec 2026). This hides the code; it is not a
// licence check, and it cannot make the program impossible to run or inspect, only hard to
// read. make-exe.mjs also embeds a V8 code cache, so the .exe stores the compiled form too.
import { readFileSync, writeFileSync } from 'node:fs';

import { build } from 'esbuild';
import JavaScriptObfuscator from 'javascript-obfuscator';

const version =
  process.env.CONNECTOR_VERSION ?? JSON.parse(readFileSync('package.json', 'utf8')).version;
if (!/^[0-9]+\.[0-9]+\.[0-9]+$/.test(version)) throw new Error(`Bad version ${version}`);

const outfile = 'dist/connector.cjs';

await build({
  entryPoints: ['src/main.ts'],
  outfile,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  minify: true,
  sourcemap: false,
  legalComments: 'external',
  // Native or optional add-ons the connector never uses.
  external: ['pg-native', 'cardinal'],
  define: { __CONNECTOR_VERSION__: JSON.stringify(version) },
  logLevel: 'warning',
});

// Obfuscate the minified bundle in place. The heavy transforms (control flow flattening, dead
// code) are left off on purpose: on a bundle this size they multiply the file and slow startup
// for little extra protection, and they are the ones most likely to break a dependency. Name
// mangling and an encoded string array already make the code unreadable.
const minified = readFileSync(outfile, 'utf8');
const obfuscated = JavaScriptObfuscator.obfuscate(minified, {
  compact: true,
  target: 'node',
  identifierNamesGenerator: 'mangled',
  renameGlobals: false,
  stringArray: true,
  stringArrayThreshold: 0.75,
  stringArrayEncoding: ['base64'],
  controlFlowFlattening: false,
  deadCodeInjection: false,
  selfDefending: false,
  disableConsoleOutput: false,
}).getObfuscatedCode();
writeFileSync(outfile, obfuscated);

process.stdout.write(`${outfile} ${version} written (minified, obfuscated)\n`);
