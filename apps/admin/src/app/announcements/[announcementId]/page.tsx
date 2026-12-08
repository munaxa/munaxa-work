import type { AnnouncementView } from '@work/announcements/contracts';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import {
  countAudience,
  saveAnnouncement,
  withdrawAnnouncement,
} from '../../../announcements/actions';
import {
  AnnouncementForm,
  type AnnouncementFormValues,
} from '../../../announcements/announcement-form';
import { loadAnnouncement } from '../../../announcements/api';
import { audienceText, inLanguage, StateBadge } from '../../../announcements/announcement-table';
import { audienceChoices, formLabels } from '../../../announcements/choices';
import { InlineAction, ReadOnlyNote } from '../../../shell/form-kit';
import { FormPage } from '../../../shell/form-page';
import type { Language, Translate } from '../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../shell/page-context';

export const metadata: Metadata = { title: 'Announcement' };

interface PageProps {
  readonly params: Promise<{ readonly announcementId: string }>;
  readonly searchParams: Promise<SearchParameters>;
}

/** A sent or withdrawn announcement, as people read it. It is never edited once sent. */
const SentAnnouncement = ({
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
  <section className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-6">
    <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
      <StateBadge t={t} language={language} announcement={announcement} />
      <span>{audienceText(t, announcement, names)}</span>
    </div>
    {(['en', 'ar'] as const)
      .filter(
        (which) =>
          announcement.title[which] !== undefined || announcement.body[which] !== undefined,
      )
      .map((which) => (
        <article
          key={which}
          dir={which === 'ar' ? 'rtl' : 'ltr'}
          lang={which}
          className="flex flex-col gap-2"
        >
          <h2 className="text-lg font-semibold">{announcement.title[which] ?? ''}</h2>
          <p className="whitespace-pre-line text-sm">{announcement.body[which] ?? ''}</p>
        </article>
      ))}
  </section>
);

const isEditable = (announcement: AnnouncementView | undefined): boolean =>
  announcement?.state === 'draft' || announcement?.state === 'scheduled';

const canWithdraw = (
  announcement: AnnouncementView | undefined,
): announcement is AnnouncementView =>
  announcement !== undefined && announcement.state !== 'withdrawn';

const titleOf = (
  t: Translate,
  language: Language,
  announcement: AnnouncementView | undefined,
): string =>
  announcement === undefined
    ? t('admin.announcements.one')
    : inLanguage(announcement.title, language);

/** What the form starts with when changing one that has not gone out. */
const formValues = (announcement: AnnouncementView): AnnouncementFormValues => ({
  announcementId: announcement.announcementId,
  version: announcement.version,
  title: announcement.title,
  body: announcement.body,
  kind: announcement.audience.kind,
  ids: announcement.audience.ids,
  ...(announcement.state === 'scheduled' && announcement.publishAt !== undefined
    ? { publishAt: announcement.publishAt }
    : {}),
});

/** Withdrawing takes it off every list; a sent one can be withdrawn, never edited. */
const Withdraw = ({
  t,
  language,
  announcement,
  back,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly announcement: AnnouncementView;
  readonly back: string;
}): ReactNode => (
  <div className="flex flex-col gap-2">
    <p className="text-sm text-muted-foreground">{t('admin.announcements.withdrawLead')}</p>
    <InlineAction
      action={withdrawAnnouncement}
      back={back}
      variant="destructive"
      label={t('admin.announcements.withdraw')}
      fields={{
        announcementId: announcement.announcementId,
        expectedVersion: String(announcement.version),
        lang: language,
      }}
    />
  </div>
);

/** One announcement: changed while it has not gone out, read once it has, withdrawn either way. */
const AnnouncementPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { announcementId } = await params;
  const path = `/announcements/${encodeURIComponent(announcementId)}`;
  const context = await pageContext(path, searchParams);
  const { language, t, back } = context;
  const [found, choices] = await Promise.all([
    loadAnnouncement(announcementId),
    audienceChoices(language),
  ]);
  const names = new Map([...choices.units, ...choices.sites].map((one) => [one.value, one.label]));
  const announcement = found.kind === 'ok' ? found.value : undefined;
  const editable = isEditable(announcement);

  return (
    <FormPage
      language={language}
      backHref={`/announcements?lang=${language}`}
      backLabel={t('admin.announcements.back')}
      title={titleOf(t, language, announcement)}
      flash={context.flash}
    >
      {announcement === undefined ? (
        <ReadOnlyNote language={language} />
      ) : editable ? (
        <AnnouncementForm
          action={saveAnnouncement}
          count={countAudience}
          units={choices.units}
          sites={choices.sites}
          labels={formLabels(t)}
          language={language}
          back={back}
          values={formValues(announcement)}
        />
      ) : (
        <SentAnnouncement t={t} language={language} announcement={announcement} names={names} />
      )}
      {!canWithdraw(announcement) ? null : (
        <Withdraw t={t} language={language} announcement={announcement} back={back} />
      )}
    </FormPage>
  );
};

export default AnnouncementPage;
