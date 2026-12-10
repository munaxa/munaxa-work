import type { ReactNode } from 'react';

import { RequestForm } from '../../../leave/request-form';
import type { LeaveTypeView, Paged } from '../../../leave/views';
import { apiGet } from '../../../shell/api';
import { mePage, single, valueOf, type MeContext } from '../../../shell/me-page';
import { PageBanner } from '../../../shell/page-parts';

/** Asking for leave: days off date to date, or hours off on one day (`?kind=hours`). */
const NewRequestPage = async ({ t, language, parameters }: MeContext): Promise<ReactNode> => {
  const types = await apiGet<Paged<LeaveTypeView>>('/me/leave/types');

  return (
    <>
      <PageBanner icon="calendarPlus" title={t('mine.newRequest')} lead={t('ui.newRequest.lead')} />
      <div className="max-w-3xl">
        <RequestForm
          types={valueOf(types)?.items ?? []}
          kind={single(parameters['kind']) === 'hours' ? 'hours' : 'days'}
          t={t}
          language={language}
        />
      </div>
    </>
  );
};

export default mePage('requests.new', NewRequestPage);
