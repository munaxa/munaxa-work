import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { Page, PageHeader, Stack } from '@munaxa/ui';

import { loadRequest, loadRequestDetail } from '../../../../leave/api';
import { directionOf, leaveTranslator } from '../../../../leave/locale';
import { Isolated, Term } from '../../../../leave/frame';
import { day } from '../../../../leave/exact';
import {
  DaysSection,
  RequestBoundaries,
  RequestNarrative,
  RequestSummary,
} from '../../../../leave/request';
import { ApprovalSection } from '../../../../leave/approval';
import { REQUEST_TONE } from '../../../../leave/tones';
import { DecisionPanel } from '../../../../leave/decide';
import { AccessState } from '../../../../shell/access-state';
import { FlashBanner } from '../../../../shell/form-kit';
import { pageContext } from '../../../../shell/page-context';
import { accessOf } from '../../../../shell/screen-access';
import type { ApiState } from '../../../../shell/api-request';
import type { Language } from '../../../../shell/locale';

import { actorJobs } from '../../../../shell/actors';
import { jobLookup, jobPeople, type JobPerson } from '../../../../shell/choices';
/**
 * One leave request, opened.
 *
 * **A 404 and a 403 are different answers here, and the route acts on the difference.** Leave
 * returns 404 rather than 403 for a request in another tenant, because "forbidden" on a leave
 * request identifier would confirm that somebody in this system asked for leave — and on a
 * sick-leave request that is close to a health disclosure. So a missing request renders Next's
 * not-found page, and a refused one renders the withheld state on this page rather than claiming
 * the request does not exist.
 *
 * **The request is asked for first and on its own.** Asking for three more things about a request
 * that may not exist would be three requests spent to render nothing.
 *
 * **`?lang=` switches language and direction together**, as everywhere else.
 */

export const metadata: Metadata = { title: 'Leave request' };

interface PageProps {
  readonly params: Promise<{ readonly leaveRequestId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const BackToLeave = ({
  t,
  language,
}: {
  readonly t: (key: string) => string;
  readonly language: Language;
}): ReactNode => (
  <a
    href={`/leave?lang=${language}`}
    className="text-xs text-muted-foreground underline underline-offset-4"
  >
    {t('leave.label.backToLeave')}
  </a>
);

/** A request the reader may not see: said once, naming the screen, with the way back. */
const Refused = ({
  language,
  back,
  state,
}: {
  readonly language: Language;
  readonly back: ReactNode;
  readonly state: ApiState;
}): ReactNode => {
  const t = leaveTranslator(language);
  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader above={back} title={t('leave.label.request')} />
        <AccessState state={state} language={language} screen={t('leave.label.request')} />
        <RequestBoundaries t={t} />
      </Page>
    </div>
  );
};

/** Who asked and who decided, named once for the page (owner ask 6 Dec 2026). */
const actorsOf = async (
  detail: Awaited<ReturnType<typeof loadRequestDetail>>,
  language: Language,
): Promise<ReadonlyMap<string, JobPerson>> =>
  actorJobs(
    [detail.request.requestedBy, ...(detail.approvals?.steps ?? []).map((step) => step.approver)],
    jobLookup(await jobPeople(language)),
    language,
  );

const LeaveRequestPage = async ({ params, searchParams }: PageProps): Promise<ReactNode> => {
  const { leaveRequestId } = await params;
  const context = await pageContext(
    `/leave/requests/${encodeURIComponent(leaveRequestId)}`,
    searchParams,
  );
  const { language } = context;
  const t = leaveTranslator(language);

  const answer = await loadRequest(leaveRequestId);

  if (answer.kind === 'missing') notFound();

  const back = <BackToLeave t={t} language={language} />;

  if (answer.kind === 'refused') {
    return (
      <Refused
        language={language}
        back={back}
        state={await accessOf(`/leave/requests/${encodeURIComponent(leaveRequestId)}`)}
      />
    );
  }

  const detail = await loadRequestDetail(answer.value);
  const { request } = detail;
  const actors = await actorsOf(detail, language);

  return (
    <div dir={directionOf(language)} lang={language}>
      <Page width="wide">
        <PageHeader
          above={back}
          title={
            <>
              {t('leave.label.request')}{' '}
              <Isolated>{`${day(request.fromDate)} — ${day(request.toDate)}`}</Isolated>
            </>
          }
          description={t('leave.label.requestLead')}
          actions={
            <Term t={t} group="state" value={request.state} tone={REQUEST_TONE[request.state]} />
          }
        />

        <FlashBanner flash={context.flash} language={language} />

        <RequestSummary t={t} language={language} actors={actors} detail={detail} />

        <DecisionPanel
          t={context.t}
          request={request}
          profile={context.profile}
          back={context.back}
          awaiting={detail.approvals?.awaiting}
          steps={detail.approvals?.approvalSteps}
        />

        <Stack gap={8}>
          <DaysSection t={t} request={request} />
          <ApprovalSection t={t} language={language} actors={actors} approvals={detail.approvals} />
          <RequestNarrative t={t} language={language} request={request} />
        </Stack>

        <RequestBoundaries t={t} />
      </Page>
    </div>
  );
};

export default LeaveRequestPage;
