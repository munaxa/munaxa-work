import type { ReactNode } from 'react';

import {
  BilingualInput,
  FieldRow,
  FormCard,
  SelectInput,
  TextInput,
  type Choice,
} from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { addCandidate } from './application-actions';
import { CANDIDATE_SOURCES, REQUISITION_REASONS } from './hiring-codes';
import { createRequisition } from './requisition-actions';

/**
 * The two "add" forms on the Hiring page (owner test 10 Dec 2026: "nothing can be added under
 * Hiring"): a new job opening, and a new candidate with their application to an advertised job.
 * Each sits in a fold that opens on click, so the page still starts with the work, not with forms.
 */

const Fold = ({
  title,
  bare = false,
  children,
}: {
  readonly title: string;
  /** Shown on its own page (Recruitment's header buttons, 14 Dec 2026): no fold around it. */
  readonly bare?: boolean;
  readonly children: ReactNode;
}): ReactNode =>
  bare ? (
    children
  ) : (
    <details className="group rounded-xl border border-border bg-card">
      <summary className="cursor-pointer list-none px-5 py-3 text-sm font-semibold">
        <span className="me-2 inline-block transition-transform group-open:rotate-90">›</span>
        {title}
      </summary>
      <div className="border-t border-border p-2">{children}</div>
    </details>
  );

export interface HiringChoices {
  readonly positions: readonly Choice[];
  readonly units: readonly Choice[];
  readonly people: readonly Choice[];
  readonly adverts: readonly Choice[];
}

const RequisitionFields = ({
  t,
  choices,
}: {
  readonly t: Translate;
  readonly choices: HiringChoices;
}): ReactNode => (
  <>
    <FieldRow>
      <SelectInput
        name="positionId"
        label={t('admin.hiring.position')}
        choices={choices.positions}
        required
      />
      <SelectInput name="unitId" label={t('admin.hiring.unit')} choices={choices.units} required />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="headcount"
        label={t('admin.hiring.headcount')}
        type="number"
        inputMode="numeric"
        defaultValue="1"
        required
      />
      <SelectInput
        name="reasonCode"
        label={t('admin.hiring.reason')}
        choices={REQUISITION_REASONS.map((value) => ({
          value,
          label: t(`admin.hiring.reasons.${value}`),
        }))}
        defaultValue="new-role"
        required
      />
    </FieldRow>
    <FieldRow>
      <SelectInput
        name="requestedBy"
        label={t('admin.hiring.requestedBy')}
        choices={choices.people}
        required
      />
      <SelectInput
        name="hiringManager"
        label={t('admin.hiring.hiringManager')}
        choices={choices.people}
      />
    </FieldRow>
    <TextInput name="targetStartDate" label={t('admin.hiring.targetStart')} type="date" />
  </>
);

export const NewRequisitionForm = ({
  t,
  language,
  back,
  choices,
  bare = false,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly choices: HiringChoices;
  readonly bare?: boolean;
}): ReactNode => (
  <Fold title={t('admin.hiring.newOpening')} bare={bare}>
    <FormCard
      title={t('admin.hiring.newOpening')}
      description={t('admin.hiring.newOpeningLead')}
      action={createRequisition}
      back={back}
      submitLabel={t('admin.hiring.saveOpening')}
    >
      <input type="hidden" name="lang" value={language} />
      <RequisitionFields t={t} choices={choices} />
    </FormCard>
  </Fold>
);

export const AddCandidateForm = ({
  t,
  language,
  back,
  choices,
  bare = false,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly choices: HiringChoices;
  readonly bare?: boolean;
}): ReactNode => (
  <Fold title={t('admin.hiring.addCandidate')} bare={bare}>
    <FormCard
      title={t('admin.hiring.addCandidate')}
      description={t('admin.hiring.addCandidateLead')}
      action={addCandidate}
      back={back}
      submitLabel={t('admin.hiring.saveCandidate')}
    >
      <input type="hidden" name="lang" value={language} />
      <BilingualInput name="name" label={t('admin.hiring.candidateName')} language={language} />
      <FieldRow>
        <TextInput name="email" label={t('admin.hiring.email')} type="email" dir="ltr" required />
        <TextInput
          name="phone"
          label={t('admin.hiring.phone')}
          type="tel"
          dir="ltr"
          hint={t('admin.hiring.phoneHint')}
        />
      </FieldRow>
      <FieldRow>
        <SelectInput
          name="sourceCode"
          label={t('admin.hiring.source')}
          choices={CANDIDATE_SOURCES.map((value) => ({
            value,
            label: t(`admin.hiring.sources.${value}`),
          }))}
          defaultValue="website"
          required
        />
        <SelectInput
          name="vacancyId"
          label={t('admin.hiring.appliesFor')}
          choices={choices.adverts}
          placeholder={t('admin.hiring.noAdvert')}
          hint={choices.adverts.length === 0 ? t('admin.hiring.noAdvertHint') : undefined}
        />
      </FieldRow>
    </FormCard>
  </Fold>
);
