'use client';

/**
 * The design system's `Checkbox`, behind a client boundary.
 *
 * `@munaxa/platform` 1.7.0 ships `Checkbox` without `'use client'` although it calls the client-only
 * `useFieldAria`, so rendering it from a server component fails the whole page. Re-exporting it from
 * a client module draws the boundary here until the package marks it itself.
 */
export { Checkbox } from '@munaxa/ui';
