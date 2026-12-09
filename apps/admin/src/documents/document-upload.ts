/**
 * The plain checks behind HR's document upload: which files are taken, and whose document it is.
 * The Documents API checks both again; these only turn an obvious mistake into a clear sentence.
 */

/** PDF, JPEG and PNG, at most 10 MB. */
export const ACCEPTED_TYPES: readonly string[] = ['application/pdf', 'image/jpeg', 'image/png'];
export const MAX_BYTES = 10 * 1024 * 1024;

export const isAcceptedFile = (file: { readonly type: string; readonly size: number }): boolean =>
  ACCEPTED_TYPES.includes(file.type) && file.size > 0 && file.size <= MAX_BYTES;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

/**
 * The owner picker sends `company:<legal entity>` or `employee:<employment>`. Anything else is not
 * an owner.
 */
export const ownerOf = (
  value: string,
): { readonly ownerType: 'legal_entity' | 'employment'; readonly ownerId: string } | undefined => {
  const [kind, id] = value.split(':');
  if (id === undefined || !UUID.test(id)) return undefined;
  if (kind === 'company') return { ownerType: 'legal_entity', ownerId: id };
  if (kind === 'employee') return { ownerType: 'employment', ownerId: id };
  return undefined;
};
