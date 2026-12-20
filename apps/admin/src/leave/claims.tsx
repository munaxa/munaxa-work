import type { ReactNode } from 'react';

import {
  BilingualInput,
  CheckboxInput,
  FieldRow,
  FormCard,
  SelectInput,
  TextInput,
} from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { ClaimTable } from './claim-tables';
import { defineClaimType } from './claim-actions';
import { CLAIM_STEPS, CLAIM_STEP_FIELDS, type ClaimView } from './claim-values';

/**
 * Overtime and reimbursement claims for HR (owner ask, 2 Dec 2026; ADR-0087): what waits on the
 * HR officer, with the receipt to open and Approve or Reject; the recent claims; and the claim
 * types, each with who decides it, in order, and whether a document is needed. Approval only:
 * HR adds an approved amount to pay by hand.
 */

interface Shared {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

/** "Direct manager, then HR officer". */
export const ClaimSteps = ({
  t,
  steps,
}: {
  readonly t: Translate;
  readonly steps: readonly string[];
}): ReactNode => {
  const choices = CLAIM_STEPS.map((step) => ({
    value: step,
    label: t(`admin.leaveSteps.step.${step}`),
  }));
  return (
    <FieldRow>
      {CLAIM_STEP_FIELDS.map((field, index) => (
        <SelectInput
          key={field}
          name={field}
          label={t(index === 0 ? 'admin.leaveSteps.first' : 'admin.leaveSteps.next')}
          choices={choices}
          required={index === 0}
          placeholder={t(index === 0 ? 'admin.form.choose' : 'admin.leaveSteps.none')}
          {...(steps[index] === undefined ? {} : { defaultValue: steps[index] })}
        />
      ))}
    </FieldRow>
  );
};

/**
 * Where each step of a claim stands, in order, as the employee sees it in the app (owner ask,
 * 5 Dec 2026): "Direct manager approved (3 Dec), then HR officer waiting now".
 */
export const stepProgress = (t: Translate, claim: ClaimView): string => {
  const decided = claim.decisions.length;
  return claim.approvalSteps
    .map((step, index) => {
      const decision = claim.decisions[index];
      const state =
        decision !== undefined
          ? `${t(`admin.claims.stepState.${decision.decision}`)} (${decision.decidedAt.slice(0, 10)})`
          : claim.state !== 'pending_approval'
            ? t('admin.claims.stepState.notNeeded')
            : index === decided
              ? t('admin.claims.stepState.waiting')
              : t('admin.claims.stepState.notYet');
      return `${t(`admin.leaveSteps.step.${step}`)} ${state}`;
    })
    .join(t('admin.leaveSteps.then'));
};

export const ClaimQueue = ({
  claims,
  names,
  canDecide,
  ...shared
}: Shared & {
  readonly claims: readonly ClaimView[];
  readonly names: ReadonlyMap<string, string>;
  readonly canDecide: boolean;
}): ReactNode => {
  const { t } = shared;
  const waiting = claims.filter((claim) => claim.awaiting === 'hr');
  const others = claims.filter((claim) => claim.awaiting !== 'hr');
  const who = (claim: ClaimView): string =>
    names.get(claim.employmentId) ?? t('admin.claims.someone');
  const progress = (claim: ClaimView): string => stepProgress(t, claim);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('admin.claims.waiting')}</h2>
      {waiting.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.claims.noneWaiting')}</p>
      ) : (
        <ClaimTable {...shared} claims={waiting} who={who} progress={progress} decide={canDecide} />
      )}
      <h2 className="text-lg font-semibold">{t('admin.claims.recent')}</h2>
      {others.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.claims.noneRecent')}</p>
      ) : (
        <ClaimTable {...shared} claims={others} who={who} progress={progress} decide={false} />
      )}
    </section>
  );
};

const ALL_KINDS = ['overtime', 'expense', 'remote_work'] as const;

export const ClaimTypeForm = ({
  t,
  language,
  back,
  kinds = ALL_KINDS,
}: Shared & { readonly kinds?: readonly string[] }): ReactNode => (
  <FormCard
    title={t('admin.claims.newType')}
    description={t('admin.claims.newTypeLead')}
    action={defineClaimType}
    back={back}
    submitLabel={t('admin.claims.addType')}
  >
    <SelectInput
      name="kind"
      label={t('admin.claims.kindLabel')}
      required
      {...(kinds.length === 1 && kinds[0] !== undefined ? { defaultValue: kinds[0] } : {})}
      choices={kinds.map((kind) => ({
        value: kind,
        label: t(`admin.claims.kind.${kind}`),
      }))}
    />
    <BilingualInput
      name="name"
      label={t('admin.leaveSetup.typeName')}
      language={language}
      required
    />
    <TextInput name="code" label={t('admin.claims.code')} hint={t('admin.leaveSetup.codeHint')} />
    <ClaimSteps t={t} steps={['line_manager', 'hr']} />
    <CheckboxInput name="attachmentRequired" label={t('admin.claims.documentRequired')} />
  </FormCard>
);
