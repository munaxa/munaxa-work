import { Badge, Button, Card, EmptyState, Input } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { decideLeave } from '../app/actions';
import { BASE_PATH } from '../shell/base-path';
import { LeaveFiles } from '../shell/file-links';
import { named, requestDays, type Language, type Translate } from '../shell/locale';
import type { EmploymentSummary, LeaveRequestView, LeaveTypeView } from './views';

type Tone = 'default' | 'success' | 'warning' | 'danger' | 'muted';

const TONES: Readonly<Record<string, Tone>> = {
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
 * The team's requests. Undecided ones carry the two decisions; the rest show where they ended.
 *
 * No justification is shown because none is sent: the API withholds the employee's own note from
 * the team view, and the card says so, so a manager knows the note exists but is HR's.
 */
export const TeamRequests = ({
  requests,
  decidable,
  empty,
  lookups,
}: {
  readonly requests: readonly LeaveRequestView[];
  readonly decidable: boolean;
  readonly empty: string;
  readonly lookups: Lookups;
}): ReactNode =>
  requests.length === 0 ? (
    <Card className="p-4">
      <EmptyState title={empty} />
    </Card>
  ) : (
    <div className="flex flex-col gap-3">
      {requests.map((request) => (
        <RequestCard
          key={request.leaveRequestId}
          request={request}
          decidable={decidable}
          lookups={lookups}
        />
      ))}
    </div>
  );

const RequestCard = ({
  request,
  decidable,
  lookups,
}: {
  readonly request: LeaveRequestView;
  readonly decidable: boolean;
  readonly lookups: Lookups;
}): ReactNode => {
  const { t, language } = lookups;
  const person = lookups.members.find((member) => member.employmentId === request.employmentId);
  const type = lookups.types.find((candidate) => candidate.leaveTypeId === request.leaveTypeId);

  return (
    <Card id={`leave-${request.leaveRequestId}`} className="flex scroll-mt-4 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{named(person?.name, language) ?? t('team.unknownPerson')}</strong>
        <Badge tone={TONES[request.state] ?? 'default'}>{t(`leave.state.${request.state}`)}</Badge>
      </div>
      <p className="text-sm">
        {named(type?.name, language) ?? '—'} ·{' '}
        <time dateTime={request.fromDate}>{request.fromDate}</time> –{' '}
        <time dateTime={request.toDate}>{request.toDate}</time> ·{' '}
        {requestDays(request.days, request.totalMinutes)} {t('team.daysHeading')}
      </p>
      {request.hasDocument === true ? (
        <LeaveFiles
          className="text-sm underline underline-offset-4"
          listPath={`/my-team/leave/requests/${encodeURIComponent(request.leaveRequestId)}/documents`}
          href={`${BASE_PATH}/leave/${encodeURIComponent(request.leaveRequestId)}/document`}
          label={t('team.openDocument')}
        />
      ) : null}
      <Turn request={request} decidable={decidable} t={t} language={language} />
    </Card>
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
  if (!decidable) return null;
  if (request.awaiting !== undefined && request.awaiting !== 'line_manager') {
    return (
      <p className="text-sm text-muted-foreground">
        {t('team.waitingFor', { step: t(`team.step.${request.awaiting}`) })}
      </p>
    );
  }
  return <Decision request={request} t={t} language={language} />;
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
    <label className="flex flex-1 flex-col gap-1 text-sm">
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
