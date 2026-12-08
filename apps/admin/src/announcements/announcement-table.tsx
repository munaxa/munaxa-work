import type { AnnouncementView } from '@work/announcements/contracts';
import type { ReactNode } from 'react';

import type { Language, Translate } from '../shell/locale';

/**
 * What HR wrote, as drawn on 8 Dec 2026: title, who it went to, and its state with the time. There
 * is deliberately no "read" column: the owner chose no read count.
 */

const TONES: Readonly<Record<string, string>> = {
  sent: 'bg-emerald-50 text-emerald-800',
  scheduled: 'bg-amber-50 text-amber-800',
  draft: 'bg-muted text-muted-foreground',
  withdrawn: 'bg-muted text-muted-foreground line-through',
};

export const inLanguage = (
  text: { readonly en?: string; readonly ar?: string },
  language: Language,
): string => (language === 'ar' ? (text.ar ?? text.en) : (text.en ?? text.ar)) ?? '';

export const whenText = (iso: string | undefined, language: Language): string =>
  iso === undefined
    ? ''
    : new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO' : 'en-GB', {
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));

/** "Everyone", or the departments or sites by name. */
export const audienceText = (
  t: Translate,
  announcement: AnnouncementView,
  names: ReadonlyMap<string, string>,
): string => {
  if (announcement.audience.kind === 'everyone') return t('admin.announcements.audience.everyone');
  const named = announcement.audience.ids.map(
    (id) => names.get(id) ?? t(`admin.announcements.audience.${announcement.audience.kind}`),
  );
  return [...new Set(named)].join(t('admin.announcements.listSeparator'));
};

export const StateBadge = ({
  t,
  language,
  announcement,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly announcement: AnnouncementView;
}): ReactNode => (
  <span
    className={`rounded-full px-3 py-1 text-xs font-semibold ${TONES[announcement.state] ?? ''}`}
  >
    {t(`admin.announcements.state.${announcement.state}`).replace(
      '{when}',
      whenText(announcement.publishAt, language),
    )}
  </span>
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
}): ReactNode => (
  <tr className="border-t border-border">
    <td className="px-3 py-2 font-medium">
      <a
        className="underline underline-offset-4"
        href={`/announcements/${encodeURIComponent(announcement.announcementId)}?lang=${language}`}
      >
        {inLanguage(announcement.title, language)}
      </a>
    </td>
    <td className="px-3 py-2">{audienceText(t, announcement, names)}</td>
    <td className="px-3 py-2">
      <StateBadge t={t} language={language} announcement={announcement} />
    </td>
  </tr>
);

export const AnnouncementTable = ({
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
    <p className="text-sm text-muted-foreground">{t('admin.announcements.empty')}</p>
  ) : (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-sm">
        <thead className="text-start text-muted-foreground">
          <tr>
            {['title', 'to', 'state'].map((column) => (
              <th key={column} className="px-3 py-2 text-start font-medium">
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
