#!/usr/bin/env node
/**
 * Bring the Work mobile app's launcher icon out of the installed @munaxa/platform.
 *
 * The platform is the single source of truth for the icon (`assets/work/app-icon/`: the staff
 * badge the owner picked on 25 Dec 2026). This copies its four PNGs, byte for byte, into
 * `apps/mobile/assets/icon/` (renamed to this app's snake_case: `icon-dark.png` -> `icon_dark.png`); then `python3 apps/mobile/tool/work_icon.py` turns the copies into
 * the Android and iOS launcher files. Never edit the copies by hand: change the platform, then run
 *
 *   node scripts/sync-app-icon.mjs            # rewrite the copies from the installed platform
 *   node scripts/sync-app-icon.mjs --check    # CI: fail if any copy differs from the platform
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');

// Resolved through the admin app, a workspace package that depends on the platform.
const requireFromAdmin = createRequire(join(ROOT, 'apps/admin/package.json'));
// The package exports no ./package.json, so find its root from an exported file.
const palettePath = requireFromAdmin.resolve('@munaxa/platform/palettes/work.json');
const platformRoot = resolve(dirname(palettePath), '../..');
const version = JSON.parse(readFileSync(join(platformRoot, 'package.json'), 'utf8')).version;
const source = join(platformRoot, 'assets/work/app-icon');
const target = join(ROOT, 'apps/mobile/assets/icon');

const FILES = ['icon.png', 'icon-dark.png', 'adaptive-background.png', 'adaptive-foreground.png'];
/** The app's file names are snake_case (docs/ENGINEERING_STANDARDS.md); the platform's are kebab-case. */
const local = (name) => name.replaceAll('-', '_');

let drift = 0;
for (const name of FILES) {
  const from = join(source, name);
  if (!existsSync(from)) {
    console.error(`@munaxa/platform ${version} has no ${relative(platformRoot, from)}`);
    process.exit(1);
  }
  const to = join(target, local(name));
  const bytes = readFileSync(from);
  const same = existsSync(to) && readFileSync(to).equals(bytes);
  if (CHECK) {
    if (!same) {
      console.error(`${relative(ROOT, to)} differs from @munaxa/platform ${version}`);
      drift += 1;
    }
  } else if (!same) {
    mkdirSync(target, { recursive: true });
    writeFileSync(to, bytes);
    console.log(`wrote ${relative(ROOT, to)}`);
  }
}
if (drift) {
  console.error(
    'Run `node scripts/sync-app-icon.mjs` and `python3 apps/mobile/tool/work_icon.py`, then commit.',
  );
  process.exit(1);
}
console.log(`app icon matches @munaxa/platform ${version}`);
