import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { MyDays, RecentPunches } from '../../attendance/my-days';
import { monthOf } from '../../attendance/time';
import type { OwnAttendance } from '../../attendance/views';
import { apiGet } from '../../shell/api';
import { mePage, single, type MeContext } from '../../shell/me-page';
import { tabHref } from '../../shell/portal-tabs';

/**
 * The reader's own clock-ins (owner ask 7 Dec 2026: "a tab for attendance history to show my clock
 * in"): a month of days, one month at a time, and the latest punches. Never a location.
 */
const AttendancePage = async ({ t, language, parameters }: MeContext): Promise<ReactNode> => {
  const today = new Date().toISOString().slice(0, 10);
  const span = monthOf(single(parameters['month']), today);
  const answer = await apiGet<OwnAttendance>(`/me/attendance?from=${span.from}&to=${span.to}`);

  if (answer.kind !== 'ok') {
    return (
      <Section title={t('attendance.heading')}>
        <p className="text-sm text-muted-foreground">
          {answer.kind === 'forbidden' ? t('attendance.notOffered') : t('portal.state.unavailable')}
        </p>
      </Section>
    );
  }
  const link = (month: string): string => `${tabHref('attendance', language)}&month=${month}`;

  return (
    <>
      <Section title={t('attendance.recent')}>
        <RecentPunches
          punches={answer.value.recentPunches}
          zone={answer.value.zone}
          t={t}
          language={language}
        />
      </Section>
      <Section
        title={t('attendance.heading')}
        description={t('attendance.month', { month: span.month })}
        actions={
          <nav className="flex gap-2 text-sm font-semibold" aria-label={t('attendance.months')}>
            <a
              className="rounded-lg border border-border px-3 py-1.5 hover:text-primary"
              href={link(span.previous)}
            >
              {t('attendance.previous')}
            </a>
            {span.month >= today.slice(0, 7) ? null : (
              <a
                className="rounded-lg border border-border px-3 py-1.5 hover:text-primary"
                href={link(span.next)}
              >
                {t('attendance.next')}
              </a>
            )}
          </nav>
        }
      >
        <MyDays attendance={answer.value} t={t} language={language} />
      </Section>
    </>
  );
};

export default mePage('attendance', AttendancePage);
