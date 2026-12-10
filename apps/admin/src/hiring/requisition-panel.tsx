import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { RequisitionSnapshot } from '@work/recruitment/contracts';

import { BilingualInput, FieldRow, FormCard, InlineAction, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import {
  advertiseRequisition,
  closeRequisition,
  closeVacancy,
  decideRequisition,
  submitRequisition,
} from './requisition-actions';

/**
 * What HR can do next with one job opening (owner, 10 Dec 2026: "Build hiring"): send it for
 * approval, approve or turn it down, advertise it, stop an advert, close it. Only the steps the
 * opening's status allows are offered; the API checks again.
 */

interface PanelProps {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly snapshot: RequisitionSnapshot;
}

const Buttons = ({ t, back, snapshot }: Omit<PanelProps, 'language'>): ReactNode => {
  const { requisition } = snapshot;
  const fields = {
    requisitionId: requisition.requisitionId,
    expectedVersion: String(requisition.version),
  };
  const status = requisition.status;
  return (
    <div className="flex flex-wrap gap-2">
      {status === 'draft' || status === 'rejected' ? (
        <InlineAction
          action={submitRequisition}
          back={back}
          fields={fields}
          label={t('admin.hiring.submit')}
          variant="default"
        />
      ) : null}
      {status === 'pending_approval' ? (
        <>
          <InlineAction
            action={decideRequisition}
            back={back}
            fields={{ ...fields, decision: 'approved' }}
            label={t('admin.hiring.approve')}
            variant="default"
          />
          <InlineAction
            action={decideRequisition}
            back={back}
            fields={{ ...fields, decision: 'rejected' }}
            label={t('admin.hiring.turnDown')}
            variant="destructive"
          />
        </>
      ) : null}
      {status === 'open' ? (
        <InlineAction
          action={closeRequisition}
          back={back}
          fields={fields}
          label={t('admin.hiring.closeFilled')}
        />
      ) : null}
      {status === 'draft' ||
      status === 'approved' ||
      status === 'open' ||
      status === 'pending_approval' ? (
        <InlineAction
          action={closeRequisition}
          back={back}
          fields={{ ...fields, cancel: 'yes' }}
          label={t('admin.hiring.cancelOpening')}
          variant="destructive"
        />
      ) : null}
    </div>
  );
};

const Adverts = ({ t, back, snapshot }: Omit<PanelProps, 'language'>): ReactNode => {
  const live = snapshot.vacancies.filter((vacancy) => vacancy.status !== 'closed');
  if (live.length === 0) return null;
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {live.map((vacancy) => (
        <li key={vacancy.vacancyId} className="flex flex-wrap items-center gap-3">
          <span className="font-medium">{vacancy.title.en}</span>
          <span className="text-muted-foreground" dir="rtl" lang="ar">
            {vacancy.title.ar}
          </span>
          <span className="text-muted-foreground">
            {t(`recruitment.status.vacancy.${vacancy.status}`)}
          </span>
          <InlineAction
            action={closeVacancy}
            back={back}
            fields={{ vacancyId: vacancy.vacancyId, expectedVersion: String(vacancy.version) }}
            label={t('admin.hiring.stopAdvert')}
          />
        </li>
      ))}
    </ul>
  );
};

export const RequisitionPanel = ({ t, language, back, snapshot }: PanelProps): ReactNode => {
  const status = snapshot.requisition.status;
  const canAdvertise = status === 'approved' || status === 'open';
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-base font-semibold">{t('admin.hiring.nextSteps')}</h2>
        <p className="text-sm text-muted-foreground">{t(`admin.hiring.statusHint.${status}`)}</p>
        <Buttons t={t} back={back} snapshot={snapshot} />
        <Adverts t={t} back={back} snapshot={snapshot} />
      </Card>
      {canAdvertise ? (
        <FormCard
          title={t('admin.hiring.advertise')}
          description={t('admin.hiring.advertiseLead')}
          action={advertiseRequisition}
          back={back}
          submitLabel={t('admin.hiring.publishAdvert')}
        >
          <input type="hidden" name="requisitionId" value={snapshot.requisition.requisitionId} />
          <input type="hidden" name="lang" value={language} />
          <BilingualInput name="title" label={t('admin.hiring.advertTitle')} language={language} />
          <BilingualInput
            name="description"
            label={t('admin.hiring.advertText')}
            language={language}
            required={false}
          />
          <FieldRow>
            <TextInput name="closesOn" label={t('admin.hiring.closesOn')} type="date" />
          </FieldRow>
        </FormCard>
      ) : null}
    </div>
  );
};
