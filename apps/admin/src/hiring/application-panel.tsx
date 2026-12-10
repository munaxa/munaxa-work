import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { ApplicationSnapshot, OfferView } from '@work/recruitment/contracts';

import { FieldRow, FormCard, InlineAction, SelectInput, TextInput } from '../shell/form-kit';
import type { Translate } from '../shell/locale';

import {
  answerOffer,
  closeApplication,
  decideOffer,
  hireCandidate,
  issueOffer,
  makeOffer,
  moveApplication,
} from './application-actions';
import { CLOSE_REASONS, EMPLOYMENT_TYPES, MOVABLE } from './hiring-codes';

/**
 * What HR can do next with one application (owner, 10 Dec 2026: "Build hiring"): move it along,
 * turn it down, make an offer and take it through approval to the candidate's answer, and hire.
 * Only the steps the application's status allows are offered; the API checks again.
 */

interface PanelProps {
  readonly t: Translate;
  readonly back: string;
  readonly snapshot: ApplicationSnapshot;
}

const OPEN = new Set<string>(MOVABLE);
const LIVE_OFFER = new Set(['draft', 'pending_approval', 'approved', 'issued', 'accepted']);

const latestOffer = (offers: readonly OfferView[]): OfferView | undefined =>
  offers.find((offer) => LIVE_OFFER.has(offer.status));

const typeChoices = (t: Translate): { value: string; label: string }[] =>
  EMPLOYMENT_TYPES.map((value) => ({ value, label: t(`admin.hiring.types.${value}`) }));

const MoveAndClose = ({ t, back, snapshot }: PanelProps): ReactNode => {
  const { application } = snapshot;
  const fields = {
    applicationId: application.applicationId,
    expectedVersion: String(application.version),
  };
  return (
    <div className="flex flex-wrap items-end gap-3">
      <form action={moveApplication} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="back" value={back} />
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <SelectInput
          name="status"
          label={t('admin.hiring.moveTo')}
          choices={MOVABLE.filter((status) => status !== application.status).map((value) => ({
            value,
            label: t(`recruitment.status.application.${value}`),
          }))}
          required
        />
        <button
          type="submit"
          className="h-9 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted"
        >
          {t('admin.hiring.move')}
        </button>
      </form>
      <form action={closeApplication} className="flex flex-wrap items-end gap-2">
        <input type="hidden" name="back" value={back} />
        {Object.entries(fields).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <input type="hidden" name="outcome" value="rejected" />
        <SelectInput
          name="reasonCode"
          label={t('admin.hiring.turnDownReason')}
          choices={CLOSE_REASONS.map((value) => ({
            value,
            label: t(`admin.hiring.closeReasons.${value}`),
          }))}
          required
        />
        <button
          type="submit"
          className="h-9 rounded-lg border border-destructive px-3 text-sm font-medium text-destructive hover:bg-muted"
        >
          {t('admin.hiring.turnDown')}
        </button>
      </form>
      <InlineAction
        action={closeApplication}
        back={back}
        fields={{ ...fields, outcome: 'withdrawn' }}
        label={t('admin.hiring.candidateWithdrew')}
      />
    </div>
  );
};

/** Two buttons for one decision: yes in the main colour, no in red. */
const YesNo = ({
  action,
  back,
  fields,
  name,
  yes,
  no,
}: {
  readonly action: (form: FormData) => Promise<void>;
  readonly back: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly name: string;
  readonly yes: readonly [string, string];
  readonly no: readonly [string, string];
}): ReactNode => (
  <div className="flex flex-wrap gap-2">
    <InlineAction
      action={action}
      back={back}
      fields={{ ...fields, [name]: yes[0] }}
      label={yes[1]}
      variant="default"
    />
    <InlineAction
      action={action}
      back={back}
      fields={{ ...fields, [name]: no[0] }}
      label={no[1]}
      variant="destructive"
    />
  </div>
);

const OfferSteps = ({
  t,
  back,
  snapshot,
  offer,
}: PanelProps & { readonly offer: OfferView }): ReactNode => {
  const fields = { offerId: offer.offerId, expectedVersion: String(offer.version) };
  switch (offer.status) {
    case 'pending_approval':
      return (
        <YesNo
          action={decideOffer}
          back={back}
          fields={fields}
          name="decision"
          yes={['approved', t('admin.hiring.approveOffer')]}
          no={['rejected', t('admin.hiring.turnDown')]}
        />
      );
    case 'approved':
      return (
        <InlineAction
          action={issueOffer}
          back={back}
          fields={{ ...fields, applicationVersion: String(snapshot.application.version) }}
          label={t('admin.hiring.giveOffer')}
          variant="default"
        />
      );
    case 'issued':
      return (
        <YesNo
          action={answerOffer}
          back={back}
          fields={fields}
          name="response"
          yes={['accepted', t('admin.hiring.accepted')]}
          no={['declined', t('admin.hiring.declined')]}
        />
      );
    default:
      return null;
  }
};

const HireForm = ({
  t,
  back,
  snapshot,
  offer,
}: PanelProps & { readonly offer: OfferView }): ReactNode => (
  <FormCard
    title={t('admin.hiring.hire')}
    description={t('admin.hiring.hireLead')}
    action={hireCandidate}
    back={back}
    submitLabel={t('admin.hiring.hire')}
  >
    <input type="hidden" name="applicationId" value={snapshot.application.applicationId} />
    <input type="hidden" name="expectedVersion" value={String(snapshot.application.version)} />
    <FieldRow>
      <TextInput
        name="startDate"
        label={t('admin.hiring.startDate')}
        type="date"
        defaultValue={offer.proposedStartDate}
        required
      />
      <SelectInput
        name="employmentType"
        label={t('admin.hiring.employmentType')}
        choices={typeChoices(t)}
        defaultValue={offer.proposedEmploymentTypeCode ?? 'full-time'}
        required
      />
    </FieldRow>
  </FormCard>
);

const OfferForm = ({ t, back, snapshot }: PanelProps): ReactNode => (
  <FormCard
    title={t('admin.hiring.makeOffer')}
    description={t('admin.hiring.makeOfferLead')}
    action={makeOffer}
    back={back}
    submitLabel={t('admin.hiring.sendOffer')}
  >
    <input type="hidden" name="applicationId" value={snapshot.application.applicationId} />
    <FieldRow>
      <TextInput name="startDate" label={t('admin.hiring.startDate')} type="date" required />
      <TextInput name="expiresOn" label={t('admin.hiring.answerBy')} type="date" />
    </FieldRow>
    <SelectInput
      name="employmentType"
      label={t('admin.hiring.employmentType')}
      choices={typeChoices(t)}
      defaultValue="full-time"
      required
    />
  </FormCard>
);

export const ApplicationPanel = ({ t, back, snapshot }: PanelProps): ReactNode => {
  const status = snapshot.application.status;
  const offer = latestOffer(snapshot.offers);
  const open = OPEN.has(status) || status === 'offered';
  if (!open) return null;
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3 p-5">
        <h2 className="text-base font-semibold">{t('admin.hiring.nextSteps')}</h2>
        {OPEN.has(status) ? <MoveAndClose t={t} back={back} snapshot={snapshot} /> : null}
        {offer === undefined ? null : (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-muted-foreground">
              {offer.offerNumber} · {t(`recruitment.status.offer.${offer.status}`)}
            </p>
            <OfferSteps t={t} back={back} snapshot={snapshot} offer={offer} />
          </div>
        )}
      </Card>
      {offer === undefined && OPEN.has(status) ? (
        <OfferForm t={t} back={back} snapshot={snapshot} />
      ) : null}
      {offer?.status === 'accepted' ? (
        <HireForm t={t} back={back} snapshot={snapshot} offer={offer} />
      ) : null}
    </div>
  );
};
