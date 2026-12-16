import type { ReactNode } from 'react';

/**
 * A person's picture, or their initials when People holds none (3 Dec 2026). The one avatar of the
 * admin website (owner test, 16 Dec 2026: the photo shows in All employees but nowhere else): every
 * table, list, card, chart and header that puts a circle before a name draws it with this.
 *
 * The picture is asked for only when the screen was told People keeps one (`people-photo.<id>`),
 * and the reference is part of the address, so a new picture is a new address rather than a stale
 * one, and a list never asks for a picture that is not there. Decorative: the name always sits
 * next to it.
 */

const PHOTO_PREFIX = 'people-photo.';

const SIZES = {
  xs: 'size-6 text-[10px]',
  sm: 'size-9 text-xs',
  row: 'size-10 text-sm',
  md: 'size-14 text-xl',
  lg: 'size-20 text-2xl',
  xl: 'size-36 text-4xl',
} as const;

/** `accent` for headers and the Employees list; `rose` for the soft circles in tables. */
const TONES = {
  accent: 'bg-accent text-accent-foreground',
  rose: 'work-tone-rose text-[var(--work-ink)]',
} as const;

export type AvatarSize = keyof typeof SIZES;

export const photoAddress = (
  personId: string | undefined,
  photoReference: string | undefined,
): string | undefined =>
  personId !== undefined && personId !== '' && photoReference?.startsWith(PHOTO_PREFIX) === true
    ? `/people/${encodeURIComponent(personId)}/photo?v=${encodeURIComponent(photoReference.slice(PHOTO_PREFIX.length))}`
    : undefined;

/** The first letters of a name's first two words, for the circle before it. */
export const initialsOf = (name: string | undefined): string => {
  const letters = (name ?? '')
    .trim()
    .split(/\s+/u)
    .filter((word) => word !== '')
    .slice(0, 2)
    // "Al-" (ال) is an article, not a name: "يزن القضاة" gives ي and ق.
    .map((word) =>
      word
        .replace(/^ال(?=\p{L}{2})/u, '')
        .slice(0, 1)
        .toUpperCase(),
    );
  // Arabic letters are kept apart so two of them do not join into one shape.
  return letters.join(letters.some((letter) => /\p{Script=Arabic}/u.test(letter)) ? '\u200c' : '');
};

export const PersonAvatar = ({
  personId,
  photoReference,
  name,
  size = 'sm',
  tone = 'accent',
}: {
  readonly personId: string | undefined;
  readonly photoReference: string | undefined;
  readonly name: string | undefined;
  readonly size?: AvatarSize;
  readonly tone?: keyof typeof TONES;
}): ReactNode => {
  const address = photoAddress(personId, photoReference);
  const frame = `grid shrink-0 place-items-center overflow-hidden rounded-full font-display font-semibold ${TONES[tone]} ${SIZES[size]}`;
  return (
    <span aria-hidden="true" className={frame}>
      {address === undefined ? (
        initialsOf(name)
      ) : (
        // A plain <img>: the address is this portal's own and answers no-store, so the framework's
        // image optimiser would only add a cache in front of a picture that must not be cached.
        <img src={address} alt="" className="size-full object-cover" loading="lazy" />
      )}
    </span>
  );
};
