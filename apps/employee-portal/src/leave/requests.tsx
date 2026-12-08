import { Badge, Button, Card, EmptyState } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { cancelApprovedLeave, withdrawLeave } from '../app/actions';
import { BASE_PATH } from '../shell/base-path';
import { named, requestDays, type Language, type Translate } from '../shell/locale';
import { LeaveFiles } from '../shell/file-links';
import { tabHref } from '../shell/portal-tabs';
import type { LeaveRequestView, LeaveTypeView } from './views';

type Tone = 'default' | 'success' | 'warning' | 'danger' | 'muted';

const TONES: Readonly<Record<string, Tone>> = {
  approved: 'success',
  pending_approval: 'warning',
  draft: 'warning',
  rejected: 'danger',
};

/** Still open to the reader: taking it back is allowed until the last step decides (7 Dec ask). */
const UNDECIDED = new Set(['draft', 'pending_approval']);

/** Approved leave the reader may still cancel because they came to work: until its last day. */
const cancellable = (request: LeaveRequestView, today: string): boolean =>
  (request.state === 'approved' || request.state === 'taken') && request.toDate >= today;

/** Today in Amman (UTC+3 all year), the same day the server checks against. */
const todayHere = (): string =>
  new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** A request the reader cancelled or took back leaves the list (owner ask 7 Dec 2026). */
const GONE = new Set(['withdrawn', 'cancelled']);

export const visibleRequests = (
  requests: readonly LeaveRequestView[],
): readonly LeaveRequestView[] => requests.filter((request) => !GONE.has(request.state));

const typeName = (
  request: LeaveRequestView,
  types: readonly LeaveTypeView[],
  language: Language,
): string =>
  named(types.find((type) => type.leaveTypeId === request.leaveTypeId)?.name, language) ?? '—';

/** The reader's own requests as cards: what, when, how far through its approvals, and why. */
export const Requests = ({
  requests,
  types,
  t,
  language,
}: {
  readonly requests: readonly LeaveRequestView[];
  readonly types: readonly LeaveTypeView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const shown = visibleRequests(requests);

  if (shown.length === 0) {
    return (
      <Card className="p-4">
        <EmptyState title={t('mine.noRequests')} />
      </Card>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {shown.map((request) => (
        <li key={request.leaveRequestId}>
          <RequestCard request={request} types={types} t={t} language={language} />
        </li>
      ))}
    </ul>
  );
};

/** The latest three, for the home page, with a way to all of them. */
export const RecentRequests = ({
  requests,
  types,
  t,
  language,
}: {
  readonly requests: readonly LeaveRequestView[];
  readonly types: readonly LeaveTypeView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <div className="flex flex-col gap-3">
    <Requests
      requests={visibleRequests(requests).slice(0, 3)}
      types={types}
      t={t}
      language={language}
    />
    <a
      className="self-start text-sm font-semibold text-primary underline underline-offset-4"
      href={tabHref('requests', language)}
    >
      {t('home.allRequests')}
    </a>
  </div>
);

const RequestCard = ({
  request,
  types,
  t,
  language,
}: {
  readonly request: LeaveRequestView;
  readonly types: readonly LeaveTypeView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <Card
    className={`flex flex-col gap-3 border-s-4 p-4 ${
      request.state === 'approved'
        ? 'border-s-emerald-500'
        : request.state === 'rejected'
          ? 'border-s-red-500'
          : 'border-s-amber-500'
    }`}
  >
    <div className="flex flex-wrap items-center gap-2">
      <span className="rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">
        {typeName(request, types, language)}
      </span>
      <Badge tone={TONES[request.state] ?? 'default'}>{t(`leave.state.${request.state}`)}</Badge>
      <span className="ms-auto text-sm text-muted-foreground">
        {t('requests.days', { days: requestDays(request.days, request.totalMinutes) })}
      </span>
    </div>
    <p className="font-semibold" dir="ltr">
      <time dateTime={request.fromDate}>{request.fromDate}</time>
      {request.toDate === request.fromDate ? null : (
        <>
          {' → '}
          <time dateTime={request.toDate}>{request.toDate}</time>
        </>
      )}
    </p>
    <Steps request={request} t={t} />
    <Notes request={request} t={t} />
    <Actions request={request} t={t} language={language} />
  </Card>
);

/** The reader's own note and the approver's answer, where there is one. */
const Notes = ({
  request,
  t,
}: {
  readonly request: LeaveRequestView;
  readonly t: Translate;
}): ReactNode => (
  <>
    {request.justification === undefined || request.justification === '' ? null : (
      <p className="rounded-lg bg-muted px-3 py-2 text-sm">
        <span className="font-semibold">{t('requests.yourNote')}</span> {request.justification}
      </p>
    )}
    {request.ownDecision?.comment === undefined ? null : (
      <p className="rounded-lg bg-primary/5 px-3 py-2 text-sm">
        <span className="font-semibold">{t('mine.managerComment')}</span>{' '}
        {request.ownDecision.comment}
      </p>
    )}
  </>
);

/** Opening the document, and cancelling a request that is not yet fully approved. */
const Actions = ({
  request,
  t,
  language,
}: {
  readonly request: LeaveRequestView;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode =>
  request.hasDocument !== true &&
  !UNDECIDED.has(request.state) &&
  !cancellable(request, todayHere()) ? null : (
    <div className="flex flex-wrap items-center gap-3">
      {request.hasDocument === true ? (
        <LeaveFiles
          className="text-sm underline underline-offset-4"
          listPath={`/me/leave/requests/${encodeURIComponent(request.leaveRequestId)}/documents`}
          href={`${BASE_PATH}/leave/${encodeURIComponent(request.leaveRequestId)}/document`}
          label={t('mine.openDocument')}
        />
      ) : null}
      {UNDECIDED.has(request.state) ? (
        <form action={withdrawLeave} className="ms-auto">
          <input type="hidden" name="lang" value={language} />
          <input type="hidden" name="leaveRequestId" value={request.leaveRequestId} />
          <input type="hidden" name="version" value={request.version} />
          <Button type="submit" variant="outline" size="sm">
            {t('requests.cancel')}
          </Button>
        </form>
      ) : null}
      {cancellable(request, todayHere()) ? (
        <form action={cancelApprovedLeave} className="ms-auto">
          <input type="hidden" name="lang" value={language} />
          <input type="hidden" name="leaveRequestId" value={request.leaveRequestId} />
          <input type="hidden" name="version" value={request.version} />
          <Button type="submit" variant="outline" size="sm">
            {t('requests.cameToWork')}
          </Button>
        </form>
      ) : null}
    </div>
  );

/** Each approval step in order: done, waiting now, or still to come. */
const Steps = ({
  request,
  t,
}: {
  readonly request: LeaveRequestView;
  readonly t: Translate;
}): ReactNode => {
  const steps = request.approvalSteps ?? [];

  if (steps.length === 0) return null;
  return (
    <ol className="flex flex-wrap items-center gap-2 text-xs" aria-label={t('requests.steps')}>
      {steps.map((step, index) => {
        const decided = request.stepDecisions?.[index];
        const status =
          decided !== undefined
            ? decided.decision === 'approved'
              ? 'approved'
              : 'rejected'
            : request.awaiting === step && UNDECIDED.has(request.state)
              ? 'waiting'
              : 'later';

        return (
          <li
            key={`${step}-${String(index)}`}
            className={`rounded-full px-2.5 py-1 font-semibold ${
              status === 'approved'
                ? 'bg-emerald-100 text-emerald-800'
                : status === 'rejected'
                  ? 'bg-red-100 text-red-800'
                  : status === 'waiting'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-muted text-muted-foreground'
            }`}
          >
            {t(`requests.step.${step}`)} · {t(`requests.stepState.${status}`)}
          </li>
        );
      })}
    </ol>
  );
};
