import type { ReactNode } from 'react';

import { MissedAndFixed } from '../../../attendance/my-days';
import type { OwnAttendance } from '../../../attendance/views';
import { apiGet } from '../../../shell/api';
import { mePage, type MeContext } from '../../../shell/me-page';
import { Empty, PageBanner, Panel } from '../../../shell/page-parts';

/**
 * Attendance requests (owner, 10 Dec 2026): what is missing on the reader's days and what HR has
 * fixed. Only HR corrects punches (owner, 9 Dec 2026), so nothing here sends a request.
 */
const AttendanceRequestsPage = async ({ t, language }: MeContext): Promise<ReactNode> => {
  const answer = await apiGet<OwnAttendance>('/me/attendance');

  return (
    <>
      <PageBanner
        icon="listChecks"
        title={t('ui.attendance.requestsTitle')}
        lead={t('ui.attendance.requestsLead')}
      />
      {answer.kind === 'ok' ? (
        <MissedAndFixed
          missed={answer.value.missedPunches ?? []}
          fixes={answer.value.recentFixes ?? []}
          zone={answer.value.zone}
          t={t}
          language={language}
        />
      ) : (
        <Panel title={t('ui.attendance.requestsTitle')}>
          <Empty>
            {answer.kind === 'forbidden'
              ? t('attendance.notOffered')
              : t('portal.state.unavailable')}
          </Empty>
        </Panel>
      )}
    </>
  );
};

export default mePage('attendance.requests', AttendanceRequestsPage);
