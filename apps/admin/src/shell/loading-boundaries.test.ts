import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * No page that saves anything sits under a `loading.tsx`.
 *
 * Every form posts a server action that redirects back to the page it came from, with `?r=` naming
 * the outcome. Under Next 15.5, when a `loading.tsx` wraps that page (in its own folder or any
 * folder above it), the browser receives the redirect and never follows it: the write is made, the
 * page does not change, and the person presses Save again. A skeleton is scoped with a route group
 * such as `(register)` to the read-only page that wants it instead.
 */

const APP = 'src/app';

/** Modules whose components render a `<form action={…}>`, and the pages that render one inline. */
const FORM_MODULES = /from '[^']*\/(actions|form-page|manage|decide|setup-forms)'/;
const INLINE_FORM = /action=\{/;
/** `form-kit` also exports `FlashBanner`, which only shows an outcome and saves nothing. */
const FORM_KIT = /import \{([^}]*)\} from '[^']*\/form-kit'/;

const savesSomething = (source: string): boolean => {
  const kit = FORM_KIT.exec(source)?.[1] ?? '';
  const fromKit = kit
    .split(',')
    .map((name) => name.trim())
    .filter((name) => name !== '' && name !== 'FlashBanner');
  return FORM_MODULES.test(source) || INLINE_FORM.test(source) || fromKit.length > 0;
};

const pagesUnder = (folder: string): string[] =>
  readdirSync(folder).flatMap((entry) => {
    const path = join(folder, entry);
    if (statSync(path).isDirectory()) return pagesUnder(path);
    return entry === 'page.tsx' ? [path] : [];
  });

const loadingAbove = (page: string): string | undefined => {
  for (let folder = dirname(page); folder.startsWith(APP); folder = dirname(folder)) {
    const loading = join(folder, 'loading.tsx');
    if (existsSync(loading)) return loading;
  }
  return undefined;
};

describe('loading boundaries', () => {
  it('never wrap a page that saves something', () => {
    const saving = pagesUnder(APP).filter((page) => savesSomething(readFileSync(page, 'utf8')));

    expect(saving.length).toBeGreaterThan(5);
    expect(saving.map((page) => [page, loadingAbove(page)])).toEqual(
      saving.map((page) => [page, undefined]),
    );
  });
});
