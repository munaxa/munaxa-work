import { redirect } from 'next/navigation';

import { single, type SearchParameters } from '../../../shell/page-context';

/**
 * Clock-in areas moved to Settings > Company structure > Work sites (owner, 14 Dec 2026). Old links
 * and bookmarks land there, keeping the language, the site being changed and the rules page.
 */
const WorkSitesMoved = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<never> => {
  const asked = await searchParams;
  const kept = new URLSearchParams({ view: 'sites' });
  for (const name of ['lang', 'edit', 'rulesPage']) {
    const value = single(asked[name]);
    if (value !== undefined) kept.set(name, value);
  }
  redirect(`/organization?${kept.toString()}`);
};

export default WorkSitesMoved;
