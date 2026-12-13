import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { loadApprovals } from '../../../approvals/api';
import {
  ApprovalFigures,
  KINDS,
  KindChips,
  WaitingList,
  flowItems,
  type KindFilter,
} from '../../../approvals/board';
import { approvalsTranslator } from '../../../approvals/locale';
import { DecidedSection } from '../../../approvals/queue';
import { loadStepLimits, loadWaiting } from '../../../home/waiting';
import { directionOf, isLanguage, type Language } from '../../../shell/locale';
import { companyToday } from '../../../reports/dates';
import { PageHeading, PageTabs } from '../../../shell/page-tabs';
import { currentProfile } from '../../../shell/session-profile';

/**
 * Approvals (redesigned, owner 13 Dec 2026): no banner; tabs "Waiting for me" and "Decided by me";
 * one big card for what waits on the reader with the oldest first to review, four figures, filter
 * chips, and ONE list of everything waiting: leave and claims on their own steps (the doctor's, HR's
 * or the manager's) and the approval processes in Workflow.
 *
 * **Whose queue this is was decided by the request.** No read carries an identity; the API resolves
 * the caller. A queue the reader may not read is left out and never shown as clear.
 */

export const metadata: Metadata = { title: 'Approvals' };

interface PageProps {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const single = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

const ApprovalsPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const parameters = await searchParams;
  const requested = single(parameters['lang']);
  const language: Language = isLanguage(requested) ? requested : 'en';
  const t = approvalsTranslator(language);
  const decidedTab = single(parameters['tab']) === 'decided';
  const kind: KindFilter = KINDS.find((one) => one === single(parameters['kind'])) ?? 'all';
  const [approvals, [waiting, limits]] = await Promise.all([
    loadApprovals(),
    currentProfile().then((profile) =>
      Promise.all([loadWaiting(profile, language), loadStepLimits(profile)]),
    ),
  ]);
  // Leave and claims wait on their own steps, never in Workflow (owner test 10 Dec 2026).
  const own = (waiting?.items ?? []).filter((item) => item.kind !== 'approval');
  const items = [...own, ...flowItems(approvals.pending, language)].sort((a, b) =>
    a.date.localeCompare(b.date),
  );
  const board = {
    t,
    language,
    items,
    pending: approvals.pending,
    today: companyToday(),
    limits,
  };
  const tabs = [
    { key: 'waiting', label: t('admin.queue.tab.waiting'), href: `/approvals?lang=${language}` },
    {
      key: 'decided',
      label: t('admin.queue.tab.decided'),
      href: `/approvals?tab=decided&lang=${language}`,
    },
  ];

  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <PageHeading title={t('admin.approvals.title')} lead={t('admin.queue.lead')} />
      <PageTabs
        label={t('admin.queue.tab.label')}
        tabs={tabs}
        current={decidedTab ? 'decided' : 'waiting'}
      />
      {decidedTab ? (
        <DecidedSection t={t} language={language} decided={approvals.decided} />
      ) : approvals.pending === undefined && waiting === undefined ? (
        <p className="text-sm text-muted-foreground">{t('admin.notice.sectionWithheld')}</p>
      ) : (
        <>
          <ApprovalFigures {...board} />
          <KindChips t={t} language={language} kind={kind} />
          <WaitingList {...board} kind={kind} />
        </>
      )}
    </div>
  );
};

export default ApprovalsPage;
