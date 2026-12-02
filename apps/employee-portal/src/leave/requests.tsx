import { Badge, Button, Card, EmptyState, TBody, TD, TH, THead, TR, Table } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { withdrawLeave } from '../app/actions';
import { BASE_PATH } from '../shell/base-path';
import { named, requestDays, type Language, type Translate } from '../shell/locale';
import type { LeaveRequestView, LeaveTypeView } from './views';

type Tone = 'default' | 'success' | 'warning' | 'danger' | 'muted';

const TONES: Readonly<Record<string, Tone>> = {
  approved: 'success',
  pending_approval: 'warning',
  rejected: 'danger',
  withdrawn: 'muted',
  cancelled: 'muted',
};

const UNDECIDED = new Set(['draft', 'pending_approval']);

/** The reader's own requests, with the one action open to them: taking back an undecided one. */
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
  if (requests.length === 0) {
    return (
      <Card className="p-4">
        <EmptyState title={t('mine.noRequests')} />
      </Card>
    );
  }
  return (
    <Card className="overflow-x-auto p-0">
      <Table>
        <THead>
          <TR>
            <TH>{t('mine.type')}</TH>
            <TH>{t('mine.from')}</TH>
            <TH>{t('mine.to')}</TH>
            <TH>{t('mine.daysHeading')}</TH>
            <TH>{t('mine.stateHeading')}</TH>
            <TH>
              <span className="sr-only">{t('mine.withdraw')}</span>
            </TH>
          </TR>
        </THead>
        <TBody>
          {requests.map((request) => (
            <RequestRow
              key={request.leaveRequestId}
              request={request}
              types={types}
              t={t}
              language={language}
            />
          ))}
        </TBody>
      </Table>
    </Card>
  );
};

const RequestRow = ({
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
  <TR>
    <TD>
      {named(types.find((type) => type.leaveTypeId === request.leaveTypeId)?.name, language) ?? '—'}
    </TD>
    <TD>
      <time dateTime={request.fromDate}>{request.fromDate}</time>
    </TD>
    <TD>
      <time dateTime={request.toDate}>{request.toDate}</time>
    </TD>
    <TD>{requestDays(request.days, request.totalMinutes)}</TD>
    <TD>
      <Badge tone={TONES[request.state] ?? 'default'}>{t(`leave.state.${request.state}`)}</Badge>
      {request.ownDecision?.comment === undefined ? null : (
        <p className="mt-1 max-w-xs text-xs text-muted-foreground">
          {t('mine.managerComment')} {request.ownDecision.comment}
        </p>
      )}
      {request.hasDocument === true ? (
        <a
          className="mt-1 block text-xs underline underline-offset-4"
          href={`${BASE_PATH}/leave/${encodeURIComponent(request.leaveRequestId)}/document`}
          download
        >
          {t('mine.openDocument')}
        </a>
      ) : null}
    </TD>
    <TD>
      {UNDECIDED.has(request.state) ? (
        <form action={withdrawLeave}>
          <input type="hidden" name="lang" value={language} />
          <input type="hidden" name="leaveRequestId" value={request.leaveRequestId} />
          <input type="hidden" name="version" value={request.version} />
          <Button type="submit" variant="outline" size="sm">
            {t('mine.withdraw')}
          </Button>
        </form>
      ) : null}
    </TD>
  </TR>
);
