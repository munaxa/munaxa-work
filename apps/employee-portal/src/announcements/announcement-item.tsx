'use client';

import { useState, type ReactNode } from 'react';

import { markAnnouncementRead } from './actions';

/**
 * One announcement on the reader's list: the title with a red dot while unread, opening to the
 * whole message. Clicking it marks it read for this reader only.
 */
export const AnnouncementItem = ({
  announcementId,
  title,
  meta,
  body,
  read,
  open,
  unreadLabel,
}: {
  readonly announcementId: string;
  readonly title: string;
  readonly meta: string;
  readonly body: string;
  readonly read: boolean;
  readonly open: boolean;
  readonly unreadLabel: string;
}): ReactNode => {
  const [seen, setSeen] = useState(read);
  const markSeen = (): void => {
    if (seen) return;
    setSeen(true);
    void markAnnouncementRead(announcementId);
  };

  return (
    <li className="border-t border-border first:border-t-0">
      <details open={open} className="group py-3">
        {/* Marked on the reader's own click only: the newest starts open, which is not reading it. */}
        <summary className="flex cursor-pointer list-none items-start gap-3" onClick={markSeen}>
          <span
            aria-label={seen ? undefined : unreadLabel}
            className={`mt-1.5 size-2.5 shrink-0 rounded-full ${seen ? 'bg-transparent' : 'bg-red-600'}`}
          />
          <span className="flex flex-col">
            <span className="font-semibold">{title}</span>
            <span className="text-sm text-muted-foreground">{meta}</span>
          </span>
        </summary>
        <p className="mt-2 whitespace-pre-line ps-5 text-sm">{body}</p>
      </details>
    </li>
  );
};
