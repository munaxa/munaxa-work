/** Up to two initials of a name, for the round avatar ("Yazan Qudah" is "YQ"). */
export const initialsOf = (name: string | undefined): string =>
  (name ?? '')
    .split(/\s+/)
    .filter((part) => part !== '')
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('') || '·';
