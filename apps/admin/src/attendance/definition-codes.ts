/**
 * Codes for new shifts and rotas (owner pick 10 Dec 2026, "Build both forms"): made from the
 * English name, so nobody has to invent one; a short suffix keeps them apart.
 */

/** A code Attendance accepts (`a-z`, `0-9` and dashes), from a name. */
export const codeOf = (name: string, suffix: string): string => {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-+|-+$/gu, '')
    .slice(0, 40);
  return `${base === '' ? 'item' : base}-${suffix}`;
};
