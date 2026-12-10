import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import type { PlanSnapshot } from '@work/onboarding/contracts';

import { apiRead } from '../../../../shell/api-request';
import { FlashBanner } from '../../../../shell/form-kit';
import { pageContext } from '../../../../shell/page-context';
import { directionOf, textIn, translator } from '../../../../onboarding/locale';
import { PlanEditor } from '../../../../onboarding/plan-editor';

/** One onboarding checklist and its tasks, which HR adds, removes and publishes here. */

interface PageProps {
  readonly params: Promise<{ readonly planId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const PlanPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { planId } = await params;
  const context = await pageContext(
    `/onboarding/plans/${encodeURIComponent(planId)}`,
    searchParams,
  );
  const { language, back } = context;
  const t = translator(language);
  const snapshot = await apiRead<PlanSnapshot>(`/onboarding/plans/${encodeURIComponent(planId)}`);
  if (snapshot === undefined) notFound();

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-4xl flex-col gap-6 p-8"
    >
      <p className="text-sm">
        <a className="underline underline-offset-4" href={`/onboarding?lang=${language}`}>
          {t('onboarding.label.onboarding')}
        </a>
      </p>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{textIn(snapshot.plan.name, language)}</h1>
        <p className="text-sm text-muted-foreground">
          {t(`onboarding.planStatus.${snapshot.plan.status}`)}
        </p>
      </header>
      <FlashBanner flash={context.flash} language={language} />
      <PlanEditor t={t} language={language} back={back} snapshot={snapshot} />
    </div>
  );
};

export default PlanPage;
