import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { loadAnnouncements, loadCounts } from '../../announcements/api';
import { AnnouncementFigures, AnnouncementRows } from '../../announcements/board';
import { audienceChoices } from '../../announcements/choices';
import { viewOf, type AnnouncementsView } from '../../announcements/counts';
import { FlashBanner, ReadOnlyNote } from '../../shell/form-kit';
import type { Language, Translate } from '../../shell/locale';
import { BUTTON_PRIMARY, PageHeading, PageTabs, type PageTab } from '../../shell/page-tabs';
import { pageContext, type SearchParameters } from '../../shell/page-context';

export const metadata: Metadata = { title: 'Announcements' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const tabsOf = (
  t: Translate,
  language: Language,
  counts: Awaited<ReturnType<typeof loadCounts>>,
): readonly PageTab[] =>
  (['sent', 'planned', 'drafts'] as const).map((key) => {
    const count = key === 'sent' ? undefined : counts[key];
    return {
      key,
      label: t(`admin.announcements.tab.${key}`),
      href: `/announcements?view=${key}&lang=${language}`,
      ...(count === undefined ? {} : { count }),
    };
  });

const More = ({
  t,
  language,
  view,
  page,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly view: AnnouncementsView;
  readonly page: number;
}): ReactNode => (
  <a
    className="text-sm underline underline-offset-4"
    href={`/announcements?view=${view}&lang=${language}&page=${String(page + 1)}`}
  >
    {t('admin.announcements.more')}
  </a>
);

/**
 * Company > Announcements (redesigned, owner 13 Dec 2026): Sent / Planned / Drafts, one big card
 * for what is planned, English and Arabic side by side. No read count: the owner chose none.
 */
const AnnouncementsPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/announcements', searchParams);
  const { language, t } = context;
  const view = viewOf(context.parameter('view'));
  const page = Math.max(Number(context.parameter('page') ?? 0) || 0, 0);
  const [announcements, counts, choices] = await Promise.all([
    loadAnnouncements(page, view),
    loadCounts(language),
    audienceChoices(language),
  ]);
  const names = new Map([...choices.units, ...choices.sites].map((one) => [one.value, one.label]));

  return (
    <div className="flex flex-col gap-6 p-8" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <PageHeading title={t('admin.announcements.title')} lead={t('admin.announcements.lead')}>
        <a className={BUTTON_PRIMARY} href={`/announcements/new?lang=${language}`}>
          {t('admin.announcements.new')}
        </a>
      </PageHeading>
      <FlashBanner flash={context.flash} language={language} />
      {announcements.kind === 'ok' ? (
        <>
          <PageTabs
            label={t('admin.announcements.title')}
            tabs={tabsOf(t, language, counts)}
            current={view}
          />
          <AnnouncementFigures t={t} language={language} counts={counts} />
          <AnnouncementRows
            t={t}
            language={language}
            announcements={announcements.value.items}
            names={names}
          />
          {announcements.value.total > (page + 1) * 50 ? (
            <More t={t} language={language} view={view} page={page} />
          ) : null}
        </>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </div>
  );
};

export default AnnouncementsPage;
