import type { MetadataRoute } from 'next';

import { brandManifest } from '@munaxa/ui';

import { BASE_PATH } from '../shell/base-path';

/**
 * The web app manifest — what an installed Munaxa Work — Manager looks like on a home screen.
 *
 * Built from the brand registry, so the installed icon is the same approved Work app icon the
 * tab shows and the chrome colour is the same burgundy the theme paints. A hand-written manifest
 * is where a corporate icon quietly outlives a product's rebrand, because nothing renders it in
 * review.
 */
export default function manifest(): MetadataRoute.Manifest {
  // Installed from under its base path, it must open there and stay there, not at the Work host's
  // root, which is the administration portal.
  return {
    ...(brandManifest('work', 'Manager self-service.') as MetadataRoute.Manifest),
    start_url: `${BASE_PATH}/`,
    scope: `${BASE_PATH}/`,
  };
}
