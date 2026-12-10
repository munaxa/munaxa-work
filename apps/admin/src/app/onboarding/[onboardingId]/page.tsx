import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Card } from '@munaxa/ui';
import type { OnboardingSnapshot } from '@work/onboarding/contracts';

import { apiRead } from '../../../shell/api-request';
import { FlashBanner } from '../../../shell/form-kit';
import { pageContext } from '../../../shell/page-context';
import { directionOf, translator } from '../../../onboarding/locale';
import { jobNames } from '../../../onboarding/names';
import { TaskRow } from '../../../onboarding/sections';

/**
 * One joiner's onboarding: every task, with Done and Not needed while it is open (owner, 10 Dec
 * 2026: "Build hiring"). The joiner is shown by name, never by identifier.
 */

interface PageProps {
  readonly params: Promise<{ readonly onboardingId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const JoinerPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { onboardingId } = await params;
  const context = await pageContext(
    `/onboarding/${encodeURIComponent(onboardingId)}`,
    searchParams,
  );
  const { language, back } = context;
  const t = translator(language);
  const [snapshot, names] = await Promise.all([
    apiRead<OnboardingSnapshot>(`/onboarding/onboardings/${encodeURIComponent(onboardingId)}`),
    jobNames(language),
  ]);
  if (snapshot === undefined) notFound();
  const { onboarding, tasks } = snapshot;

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
        <h1 className="text-2xl font-semibold">
          {names.get(onboarding.employmentId) ?? t('admin.onboarding.unknownJoiner')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(`onboarding.state.${onboarding.state}`)} · {t('onboarding.label.plannedStart')}:{' '}
          {onboarding.plannedStartOn}
        </p>
      </header>
      <FlashBanner flash={context.flash} language={language} />
      <Card className="flex flex-col gap-3 p-6">
        <h2 className="text-lg font-medium">{t('onboarding.label.tasks')}</h2>
        {tasks.length === 0 ? (
          <p className="text-sm opacity-70">{t('onboarding.label.noPlan')}</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {tasks.map((task) => (
              <TaskRow key={task.taskId} t={t} language={language} task={task} back={back} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
};

export default JoinerPage;
