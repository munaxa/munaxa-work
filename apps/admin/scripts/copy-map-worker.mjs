// The clock-in areas map (src/attendance/site-map.tsx) runs MapLibre's worker as a module worker.
// MapLibre 6 finds it next to its own file by import.meta.url, which the Next.js bundle does not
// keep, so the worker is copied into public/ and named with setWorkerUrl. Runs before dev and build.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const pkgPath = require.resolve('maplibre-gl/package.json');
const { version } = JSON.parse(readFileSync(pkgPath, 'utf8'));
const out = join(here, '..', 'public', 'maplibre');
mkdirSync(out, { recursive: true });
copyFileSync(
  join(dirname(pkgPath), 'dist', 'maplibre-gl-worker.mjs'),
  join(out, 'maplibre-gl-worker.mjs'),
);
process.stdout.write(`maplibre-gl ${version} worker copied to public/maplibre/\n`);
