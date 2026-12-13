import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { withLogins } from '../../../leave/stand-in-data';
import { StandInForm, StandInList, type StandInView } from '../../../leave/stand-ins';
import { apiRead } from '../../../shell/api-request';
import { jobLookup, jobPeople } from '../../../shell/choices';
import { FlashBanner, ReadOnlyNote } from '../../../shell/form-kit';
import { directionOf } from '../../../shell/locale';
import { pageContext, today, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Approvers’ stand-ins' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/** Who decides for an approver who is away, and until when (owner ask, 6 Dec 2026). */
const StandInsPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/leave/stand-ins', searchParams);
  const { language, t, profile, back } = context;
  const canChange = holds(profile, 'identity.approval-cover.manage');
  const [covers, people] = await Promise.all([
    apiRead<{ readonly items: readonly StandInView[] }>('/identity/approval-covers'),
    jobPeople(language),
  ]);

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-4xl flex-col gap-6 p-8"
    >
      <header className="flex flex-col gap-1">
        <a
          className="text-sm text-primary underline underline-offset-4"
          href={`/leave/setup?lang=${language}`}
        >
          {t('admin.standIns.back')}
        </a>
        <h1 className="text-2xl font-semibold">{t('admin.standIns.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('admin.standIns.lead')}</p>
      </header>
      <FlashBanner flash={context.flash} language={language} />
      {canChange ? null : <ReadOnlyNote language={language} />}
      <StandInList
        t={t}
        back={back}
        covers={covers?.items ?? []}
        jobs={jobLookup(people)}
        canChange={canChange}
      />
      {canChange ? (
        <StandInForm
          t={t}
          language={language}
          back={back}
          people={await withLogins(people)}
          today={today()}
        />
      ) : null}
    </div>
  );
};

export default StandInsPage;
