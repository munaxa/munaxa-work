'use client';

import { useState, type ReactNode } from 'react';

import { markAnnouncementRead } from './actions';
import { Icon } from '../shell/icons';

/** One language of an announcement, as HR wrote it. */
export interface AnnouncementPart {
  readonly lang: 'en' | 'ar';
  readonly title: string;
  readonly body: string;
}

/** The whole message, in each language HR wrote it, and who sent it. */
const Message = ({
  parts,
  sender,
}: {
  readonly parts: readonly AnnouncementPart[];
  readonly sender: string | undefined;
}): ReactNode => (
  <div className="flex flex-col gap-4 border-t border-border bg-card px-5 py-4 sm:ps-20">
    {parts.map((part, index) => (
      <div key={part.lang} dir={part.lang === 'ar' ? 'rtl' : 'ltr'} lang={part.lang}>
        {index === 0 ? null : <p className="font-semibold">{part.title}</p>}
        <p className="text-sm leading-7 whitespace-pre-line">{part.body}</p>
      </div>
    ))}
    {sender === undefined ? null : (
      <span className="self-start rounded-full bg-muted px-3 py-1 text-sm font-semibold">
        {sender}
      </span>
    )}
  </div>
);

/** Whether the reader has opened it, and marking it opened the first time they do. */
const useSeen = (announcementId: string, read: boolean): readonly [boolean, () => void] => {
  const [seen, setSeen] = useState(read);

  return [
    seen,
    () => {
      if (seen) return;
      setSeen(true);
      void markAnnouncementRead(announcementId);
    },
  ];
};

/**
 * One announcement on the reader's list: the title with a red dot while unread, opening to the
 * whole message in both languages, English above Arabic (owner decision, 9 Dec 2026), whatever the
 * page's language. Clicking it marks it read for this reader only.
 */
export const AnnouncementItem = ({
  announcementId,
  title,
  meta,
  parts,
  read,
  open,
  unreadLabel,
  sender,
}: {
  readonly announcementId: string;
  readonly title: string;
  readonly meta: string;
  readonly parts: readonly AnnouncementPart[];
  readonly read: boolean;
  readonly open: boolean;
  readonly unreadLabel: string;
  readonly sender?: string;
}): ReactNode => {
  const [seen, markSeen] = useSeen(announcementId, read);

  return (
    <li id={`a-${announcementId}`} className="scroll-mt-24">
      <details
        open={open}
        className={`group me-panel overflow-hidden rounded-2xl border border-border ${
          seen ? 'bg-card' : 'me-tone-rose'
        }`}
      >
        {/* Marked on the reader's own click only: the newest starts open, which is not reading it. */}
        <summary
          className="flex cursor-pointer list-none items-center gap-4 px-5 py-4"
          onClick={markSeen}
        >
          <span
            aria-hidden="true"
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"
          >
            <Icon name="megaphone" size={22} />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-center gap-2 font-bold">
              {title}
              {seen ? null : (
                <span
                  aria-label={unreadLabel}
                  role="img"
                  className="size-2.5 shrink-0 rounded-full bg-red-600"
                />
              )}
            </span>
            <span className="text-sm text-muted-foreground">{meta}</span>
          </span>
          <Icon name="chevronDown" className="transition-transform group-open:rotate-180" />
        </summary>
        <Message parts={parts} sender={sender} />
      </details>
    </li>
  );
};
