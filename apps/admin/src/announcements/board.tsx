import type { AnnouncementView } from '@work/announcements/contracts';
import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';
import { Pill, type PillTone } from '../shell/page-tabs';
import { StatBoard } from '../shell/stat-board';
import { audienceText, inLanguage, whenText } from './announcement-table';

/**
 * Company > Announcements (redesigned, owner 13 Dec 2026): Sent / Planned / Drafts, one big card
 * for what is planned to go out, and each row with its English and Arabic titles side by side.
 * Still no read count (owner, 8 Dec 2026).
 */

import { type AnnouncementCounts, type AnnouncementsView } from './counts';

const TONE: Readonly<Record<string, PillTone>> = {
  sent: 'done',
  scheduled: 'waiting',
  draft: 'neutral',
  withdrawn: 'refused',
};

const link = (language: Language, view: AnnouncementsView): string =>
  `/announcements?view=${view}&lang=${language}`;

export const AnnouncementFigures = ({
  t,
  language,
  counts,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly counts: AnnouncementCounts;
}): ReactNode => (
  <StatBoard
    lead={{
      key: 'planned',
      label: t('admin.announcements.board.planned'),
      value: counts.planned,
      ...(counts.next === undefined
        ? {}
        : { hint: t('admin.announcements.board.next').replace('{when}', counts.next) }),
      action: { label: t('admin.announcements.board.see'), href: link(language, 'planned') },
    }}
    figures={[
      {
        key: 'month',
        label: t('admin.announcements.board.sentMonth'),
        value: counts.sentThisMonth,
        href: link(language, 'sent'),
      },
      {
        key: 'sent',
        label: t('admin.announcements.board.sentAll'),
        value: counts.sent,
        href: link(language, 'sent'),
      },
      {
        key: 'drafts',
        label: t('admin.announcements.board.drafts'),
        value: counts.drafts,
        href: link(language, 'drafts'),
      },
      {
        key: 'withdrawn',
        label: t('admin.announcements.board.withdrawn'),
        value: counts.withdrawn,
        href: link(language, 'withdrawn'),
      },
    ]}
  />
);

const Row = ({
  t,
  language,
  announcement,
  names,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly announcement: AnnouncementView;
  readonly names: ReadonlyMap<string, string>;
}): ReactNode => {
  const href = `/announcements/${encodeURIComponent(announcement.announcementId)}?lang=${language}`;
  return (
    <tr className="border-t border-border align-top">
      <td className="px-4 py-3" lang="en" dir="ltr">
        <a className="font-medium underline-offset-4 hover:underline" href={href}>
          {inLanguage(announcement.title, 'en')}
        </a>
      </td>
      <td className="px-4 py-3" lang="ar" dir="rtl">
        <a className="font-medium underline-offset-4 hover:underline" href={href}>
          {inLanguage(announcement.title, 'ar')}
        </a>
      </td>
      <td className="px-4 py-3 text-muted-foreground">{audienceText(t, announcement, names)}</td>
      <td className="px-4 py-3 text-muted-foreground">
        {whenText(announcement.publishAt ?? announcement.updatedAt, language)}
      </td>
      <td className="px-4 py-3">
        <Pill tone={TONE[announcement.state] ?? 'neutral'}>
          {t(`admin.announcements.pill.${announcement.state}`)}
        </Pill>
      </td>
    </tr>
  );
};

export const AnnouncementRows = ({
  t,
  language,
  announcements,
  names,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly announcements: readonly AnnouncementView[];
  readonly names: ReadonlyMap<string, string>;
}): ReactNode =>
  announcements.length === 0 ? (
    <p className="rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
      {t('admin.announcements.empty')}
    </p>
  ) : (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="bg-muted/40 text-muted-foreground">
          <tr>
            {['titleEn', 'titleAr', 'to', 'when', 'state'].map((column) => (
              <th key={column} className="px-4 py-2.5 text-start font-medium">
                {t(`admin.announcements.column.${column}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {announcements.map((announcement) => (
            <Row
              key={announcement.announcementId}
              t={t}
              language={language}
              announcement={announcement}
              names={names}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
