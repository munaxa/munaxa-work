import { Button, Input } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { decideLeave } from '../app/actions';
import { BASE_PATH } from '../shell/base-path';
import { LeaveFiles } from '../shell/file-links';
import { named, requestDays, type Language, type Translate } from '../shell/locale';
import { StatusPill, type Status } from '../shell/page-parts';
import { RowSummary } from './row-summary';
import type { EmploymentSummary, LeaveRequestView, LeaveTypeView } from './views';

const STATUS: Readonly<Record<string, Status>> = {
  approved: 'success',
  pending_approval: 'warning',
  rejected: 'danger',
  withdrawn: 'muted',
  cancelled: 'muted',
};

export interface Lookups {
  readonly members: readonly EmploymentSummary[];
  readonly types: readonly LeaveTypeView[];
  readonly t: Translate;
  readonly language: Language;
}

/**
 * The team's leave requests, one row each (redesign after the owner's mockups, 10 Dec 2026).
 * Undecided ones on this manager's step open with the two decisions; the rest show where they
 * ended.
 *
 * No justification is shown because none is sent: the API withholds the employee's own note from
 * the team view, and the row says so, so a manager knows the note exists but is HR's.
 */
export const TeamRequests = ({
  requests,
  decidable,
  showPerson,
  empty,
  lookups,
}: {
  readonly requests: readonly LeaveRequestView[];
  readonly decidable: boolean;
  /** Whether to name the employee on each row: the whole team is shown, not one person. */
  readonly showPerson: boolean;
  readonly empty: ReactNode;
  readonly lookups: Lookups;
}): ReactNode =>
  requests.length === 0 ? (
    empty
  ) : (
    <ul className="flex flex-col gap-2">
      {requests.map((request) => (
        <li
          key={request.leaveRequestId}
          id={`leave-${request.leaveRequestId}`}
          className="scroll-mt-24 rounded-2xl border border-border bg-card"
        >
          <RequestRow
            request={request}
            decidable={decidable}
            showPerson={showPerson}
            lookups={lookups}
          />
        </li>
      ))}
    </ul>
  );

const RequestRow = ({
  request,
  decidable,
  showPerson,
  lookups,
}: {
  readonly request: LeaveRequestView;
  readonly decidable: boolean;
  readonly showPerson: boolean;
  readonly lookups: Lookups;
}): ReactNode => {
  const { t, language } = lookups;
  const person = lookups.members.find((member) => member.employmentId === request.employmentId);
  const type = lookups.types.find((candidate) => candidate.leaveTypeId === request.leaveTypeId);
  const dates =
    request.fromDate === request.toDate
      ? request.fromDate
      : `${request.fromDate} – ${request.toDate}`;
  const count = requestDays(request.days, request.totalMinutes);
  const days = count === '1' ? t('ui.team.oneDay') : t('ui.team.days', { count });
  const status = (
    <StatusPill status={STATUS[request.state] ?? 'muted'}>
      {t(`leave.state.${request.state}`)}
    </StatusPill>
  );

  return (
    <details className="group/row" open={decidable}>
      <RowSummary
        icon="calendar"
        tone="lavender"
        person={showPerson ? (named(person?.name, language) ?? t('team.unknownPerson')) : undefined}
        title={named(type?.name, language) ?? '—'}
        when={dates}
        figure={days}
        status={status}
        detailsLabel={t('ui.team.details')}
      />
      <div className="flex flex-col gap-3 border-t border-border p-3 text-sm">
        <p className="font-semibold md:hidden">{days}</p>
        <p className="text-muted-foreground">{t('team.privacy')}</p>
        {request.hasDocument === true ? (
          <LeaveFiles
            className="underline underline-offset-4"
            listPath={`/my-team/leave/requests/${encodeURIComponent(request.leaveRequestId)}/documents`}
            href={`${BASE_PATH}/leave/${encodeURIComponent(request.leaveRequestId)}/document`}
            label={t('team.openDocument')}
          />
        ) : null}
        <Turn request={request} decidable={decidable} t={t} language={language} />
      </div>
    </details>
  );
};

/**
 * On a rule with ordered steps, the manager decides only on their own step. Before it (the company
 * doctor first, on sick leave) or after it (HR), the card says whose turn it is instead.
 */
const Turn = ({
  request,
  decidable,
  t,
  language,
}: {
  readonly request: LeaveRequestView;
  readonly decidable: boolean;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  if (request.state !== 'pending_approval') return null;
  if (request.awaiting !== undefined && request.awaiting !== 'line_manager') {
    return (
      <p className="text-muted-foreground">
        {t('team.waitingFor', { step: t(`team.step.${request.awaiting}`) })}
      </p>
    );
  }
  return decidable ? <Decision request={request} t={t} language={language} /> : null;
};

const Decision = ({
  request,
  t,
  language,
}: {
  readonly request: LeaveRequestView;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <form action={decideLeave} className="flex flex-col gap-2 sm:flex-row sm:items-end">
    <input type="hidden" name="lang" value={language} />
    <input type="hidden" name="leaveRequestId" value={request.leaveRequestId} />
    <input type="hidden" name="version" value={request.version} />
    <label className="flex flex-1 flex-col gap-1">
      {t('team.comment')}
      <Input name="comment" maxLength={1024} />
    </label>
    <div className="flex gap-2">
      <Button type="submit" name="decision" value="approved">
        {t('team.approve')}
      </Button>
      <Button type="submit" name="decision" value="rejected" variant="outline">
        {t('team.reject')}
      </Button>
    </div>
  </form>
);
