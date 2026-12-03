import type { ReactNode } from 'react';

import { initialsOf } from '../employment/record-tabs';

/**
 * A person's picture, or their initials when People holds none (3 Dec 2026).
 *
 * The picture is asked for only when the person record names one People keeps
 * (`people-photo.<id>`), and the reference is part of the address, so a new picture is a new
 * address rather than a stale one. Decorative: the name always sits next to it.
 */

const PHOTO_PREFIX = 'people-photo.';

const SIZES = {
  sm: 'size-9 text-xs',
  md: 'size-14 text-xl',
  lg: 'size-20 text-2xl',
} as const;

export const photoAddress = (
  personId: string,
  photoReference: string | undefined,
): string | undefined =>
  photoReference?.startsWith(PHOTO_PREFIX) === true
    ? `/people/${encodeURIComponent(personId)}/photo?v=${encodeURIComponent(photoReference.slice(PHOTO_PREFIX.length))}`
    : undefined;

export const PersonAvatar = ({
  personId,
  photoReference,
  name,
  size = 'sm',
}: {
  readonly personId: string;
  readonly photoReference: string | undefined;
  readonly name: string | undefined;
  readonly size?: keyof typeof SIZES;
}): ReactNode => {
  const address = photoAddress(personId, photoReference);
  const frame = `grid shrink-0 place-items-center overflow-hidden rounded-full bg-accent font-display font-semibold text-accent-foreground ${SIZES[size]}`;
  return (
    <span aria-hidden="true" className={frame}>
      {address === undefined ? (
        (initialsOf(name) ?? '')
      ) : (
        // A plain <img>: the address is this portal's own and answers no-store, so the framework's
        // image optimiser would only add a cache in front of a picture that must not be cached.
        <img src={address} alt="" className="size-full object-cover" loading="lazy" />
      )}
    </span>
  );
};
