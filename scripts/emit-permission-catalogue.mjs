#!/usr/bin/env node
/**
 * Emits Munaxa Work's permission catalogue, in the form Platform records a grant (ADR-0076).
 *
 * **What it is for.** No Platform wildcard confers a Work permission, so a Platform role granting
 * broad Work access has to enumerate its grants. Maintaining that list by hand is how it silently
 * drifts from what Work actually declares — a permission added here and forgotten there is
 * ungrantable, and the symptom is a 403 nobody can explain. This makes the list a build output of
 * the declarations themselves.
 *
 * **Why it reads the source rather than importing it.** The catalogue constant lives in TypeScript
 * that has to be compiled, and a generator that needs a build is a generator that stops working the
 * day the build breaks. Reading the declarations directly is what every other gate in `scripts/`
 * does, and it keeps this runnable on a bare checkout with no install and no registry access.
 * `work-permission-catalogue.spec.ts` asserts this output and the compiled catalogue agree, so the
 * two cannot drift apart without a test failing.
 *
 * **What it must never contain**: a credential, a tenant, a user, a key. It emits permission names,
 * which are the same strings an administrator types into a role, and nothing else.
 *
 * Usage:
 *   node scripts/emit-permission-catalogue.mjs            # JSON to stdout
 *   node scripts/emit-permission-catalogue.mjs --work     # Work's own names instead
 *   node scripts/emit-permission-catalogue.mjs --mfa-sensitive
 *       # only the permissions a session may use after a second factor (ADR-0081), from the rule
 *       # in apps/api/src/identity/mfa-sensitive-permissions.ts itself, so Identity can check its
 *       # privileged roles against Work's answer rather than a copy of it
 */

import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..');
const MODULES = join(ROOT, 'packages/modules');

/** The namespace reserved for Munaxa Work in Platform's grant space. Mirrors `platform-grants.ts`. */
const NAMESPACE = 'work:';

/** φ, exactly as ADR-0076 states it. */
const platformGrantFor = (permission) => `${NAMESPACE}${permission.replaceAll('.', ':')}`;

/**
 * A declared permission is a string literal in a module's permission object. The object is the
 * declaration — `Object.values` of it is what the module publishes as its own list — so reading its
 * literals reads the same set the application does.
 */
const LITERAL = /'([a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+)'/g;

const declaredPermissions = () => {
  const permissions = new Set();

  for (const module of readdirSync(MODULES)) {
    const application = join(MODULES, module, 'src/application');
    let entries;

    try {
      entries = readdirSync(application);
    } catch {
      continue;
    }
    for (const file of entries.filter((name) => name.endsWith('permissions.ts'))) {
      const source = readFileSync(join(application, file), 'utf8');

      for (const [, permission] of source.matchAll(LITERAL)) permissions.add(permission);
    }
  }
  return [...permissions].sort();
};

/**
 * The rule is TypeScript with no imports, so Node reads it with its own type stripping. The flag has
 * to be given when Node starts, so the script runs itself once more with it rather than asking
 * every caller to remember it.
 */
const RULE = join(ROOT, 'apps/api/src/identity/mfa-sensitive-permissions.ts');
const STRIP = '--experimental-strip-types';

const sensitiveOnly = process.argv.includes('--mfa-sensitive');
if (sensitiveOnly && !process.execArgv.includes(STRIP)) {
  process.stdout.write(
    execFileSync(
      process.execPath,
      [STRIP, '--no-warnings', fileURLToPath(import.meta.url), ...process.argv.slice(2)],
      { encoding: 'utf8' },
    ),
  );
} else {
  const declared = declaredPermissions();
  const work = sensitiveOnly
    ? declared.filter((await import(pathToFileURL(RULE).href)).isMfaSensitive)
    : declared;
  const emitWorkNames = process.argv.includes('--work');

  process.stdout.write(
    `${JSON.stringify(emitWorkNames ? work : work.map(platformGrantFor), undefined, 2)}\n`,
  );
}
