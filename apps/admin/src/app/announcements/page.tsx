import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { loadAnnouncements } from '../../announcements/api';
import { AnnouncementTable } from '../../announcements/announcement-table';
import { audienceChoices } from '../../announcements/choices';
import { ReadOnlyNote } from '../../shell/form-kit';
import { FormPage } from '../../shell/form-page';
import { pageContext, type SearchParameters } from '../../shell/page-context';

export const metadata: Metadata = { title: 'Announcements' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/**
 * Announcements HR wrote (owner, 8 Dec 2026): what was sent, what is scheduled, drafts. No read
 * count: the owner chose none.
 */
const AnnouncementsPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/announcements', searchParams);
  const { language, t } = context;
  const page = Math.max(Number(context.parameter('page') ?? 0) || 0, 0);
  const [announcements, choices] = await Promise.all([
    loadAnnouncements(page),
    audienceChoices(language),
  ]);
  const names = new Map([...choices.units, ...choices.sites].map((one) => [one.value, one.label]));

  return (
    <FormPage
      language={language}
      backHref={`/?lang=${language}`}
      backLabel={t('admin.announcements.backHome')}
      title={t('admin.announcements.title')}
      lead={t('admin.announcements.lead')}
      flash={context.flash}
    >
      {announcements.kind === 'ok' ? (
        <>
          <a
            className="inline-flex h-10 w-fit items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
            href={`/announcements/new?lang=${language}`}
          >
            {t('admin.announcements.new')}
          </a>
          <AnnouncementTable
            t={t}
            language={language}
            announcements={announcements.value.items}
            names={names}
          />
          {announcements.value.total > (page + 1) * 50 ? (
            <a
              className="text-sm underline underline-offset-4"
              href={`/announcements?lang=${language}&page=${String(page + 1)}`}
            >
              {t('admin.announcements.more')}
            </a>
          ) : null}
        </>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default AnnouncementsPage;
