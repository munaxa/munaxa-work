import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { Requests } from '../../leave/requests';
import type { LeaveRequestView, LeaveTypeView, Paged } from '../../leave/views';
import { apiGet } from '../../shell/api';
import { mePage, valueOf, type MeContext } from '../../shell/me-page';
import { tabHref } from '../../shell/portal-tabs';

/** The reader's leave requests, newest first, each with its steps, notes and a way to cancel it. */
const RequestsPage = async ({ t, language }: MeContext): Promise<ReactNode> => {
  const [types, requests] = await Promise.all([
    apiGet<Paged<LeaveTypeView>>('/me/leave/types'),
    apiGet<Paged<LeaveRequestView>>('/me/leave/requests?size=50'),
  ]);

  return (
    <Section
      title={t('mine.requests')}
      description={t('requests.lead')}
      actions={
        <a
          href={tabHref('requests', language, '/new')}
          className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90"
        >
          {t('mine.newRequest')}
        </a>
      }
    >
      <Requests
        requests={valueOf(requests)?.items ?? []}
        types={valueOf(types)?.items ?? []}
        t={t}
        language={language}
      />
    </Section>
  );
};

export default mePage('requests', RequestsPage);
