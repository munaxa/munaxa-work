import { Alert } from '@munaxa/ui';
import type { ReactNode } from 'react';

import type { Translate } from './locale';

const NOTICES = new Set([
  'sent',
  'approved',
  'withdrawn',
  'cancelled',
  'claimSent',
  'claimWithdrawn',
]);

/**
 * A reason from the address bar, shown only when it is one of our own catalogue keys. Anything
 * else is dropped, so a crafted link cannot put its own words inside a trusted alert.
 */
const knownReason = (reason: string | undefined, t: Translate): string => {
  if (reason === undefined || !/^[a-z]+(\.[a-z_-]+)+$/.test(reason)) return '';
  const text = t(reason);

  // The refusal's values (a date, a field) do not travel back through the address bar, so a
  // placeholder left in the sentence is named in words instead of shown as "{onDate}".
  return text === reason ? '' : text.replace(/\{[a-zA-Z]+\}/g, t('mine.oneOfThoseDays'));
};

/** What the reader was told after a write: what happened, or why it did not. */
export const Notice = ({
  notice,
  reason,
  t,
}: {
  readonly notice: string | undefined;
  readonly reason: string | undefined;
  readonly t: Translate;
}): ReactNode => {
  if (notice !== undefined && NOTICES.has(notice)) {
    return <Alert tone="success" title={t(`mine.notices.${notice}`)} />;
  }
  if (notice === 'failed') {
    return <Alert tone="danger" title={t('mine.failed', { reason: knownReason(reason, t) })} />;
  }
  return null;
};
