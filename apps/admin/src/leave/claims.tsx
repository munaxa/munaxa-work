import { ConfirmDelete } from '../shell/confirm-delete';
import { CancelChange } from '../shell/cancel-change';
import { FlowRow, StepChain } from '../shell/step-chain';
import type { ReactNode } from 'react';
import { Button, Card } from '@munaxa/ui';

import {
  BilingualInput,
  CheckboxInput,
  FieldRow,
  FormCard,
  InlineAction,
  SelectInput,
  TextAreaInput,
  TextInput,
} from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';

import { Chip, STATE_SWATCH } from './claim-look';
import { FileLinks } from './file-links';
import { KIND_SWATCH, stateEdge } from './palette';
import {
  addUsualClaimTypes,
  changeClaimType,
  decideClaim,
  defineClaimType,
  setClaimTypeActive,
} from './claim-actions';
import {
  CLAIM_STEPS,
  CLAIM_STEP_FIELDS,
  claimedText,
  type ClaimTypeView,
  type ClaimView,
} from './claim-values';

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
const ClaimSteps = ({ t, steps }: { readonly t: Translate; readonly steps: readonly string[] }) => {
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

const ClaimDecision = ({ t, back, claim }: Shared & { readonly claim: ClaimView }): ReactNode => (
  <form action={decideClaim} className="flex flex-col gap-2">
    <input type="hidden" name="back" value={back} />
    <input type="hidden" name="claimId" value={claim.claimId} />
    <input type="hidden" name="expectedVersion" value={String(claim.version)} />
    <TextAreaInput name="comment" label={t('admin.leaveDecision.comment')} />
    <div className="flex flex-wrap gap-2">
      <Button type="submit" name="decision" value="approved" size="sm">
        {t('admin.leaveDecision.approve')}
      </Button>
      <Button type="submit" name="decision" value="rejected" variant="destructive" size="sm">
        {t('admin.leaveDecision.reject')}
      </Button>
    </div>
  </form>
);

const ClaimLine = ({
  t,
  language,
  claim,
  who,
}: Shared & { readonly claim: ClaimView; readonly who: string }): ReactNode => (
  <div className="flex flex-col gap-2 text-sm">
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-semibold">{who}</span>
      <Chip className={`border ${KIND_SWATCH[claim.kind] ?? ''}`}>
        {claim.typeName?.[language] ?? claim.typeName?.en ?? t(`admin.claims.kind.${claim.kind}`)}
      </Chip>
      <Chip className={STATE_SWATCH[claim.state] ?? 'bg-muted text-muted-foreground'}>
        {t(`admin.claims.state.${claim.state}`)}
      </Chip>
      <span className="ms-auto text-base font-bold">
        {claimedText(claim, t('admin.claims.to'))}
      </span>
    </div>
    <div className="text-muted-foreground">
      {claim.workDate}
      {claim.project === undefined ? '' : ` · ${claim.project}`}
    </div>
    {claim.approvalSteps.length === 0 ? null : (
      <div className="text-muted-foreground">
        {t('admin.claims.approvals')} {stepProgress(t, claim)}
      </div>
    )}
    <ClaimExtras t={t} claim={claim} />
  </div>
);

/** The employee's note and the receipt, where there are. */
const ClaimExtras = ({
  t,
  claim,
}: {
  readonly t: Translate;
  readonly claim: ClaimView;
}): ReactNode => (
  <>
    {claim.note === undefined ? null : (
      <p className="whitespace-pre-wrap rounded-lg bg-muted px-3 py-2">{claim.note}</p>
    )}
    {claim.hasDocument ? (
      <FileLinks
        className="self-start font-semibold text-primary underline underline-offset-4"
        href={`/leave/claims/${claim.claimId}/document`}
        files={claim.documents}
        label={t('admin.claims.openDocument')}
      />
    ) : null}
  </>
);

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
  const waiting = claims.filter((claim) => claim.awaiting === 'hr');
  const others = claims.filter((claim) => claim.awaiting !== 'hr');
  const who = (claim: ClaimView): string =>
    names.get(claim.employmentId) ?? shared.t('admin.claims.someone');
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{shared.t('admin.claims.waiting')}</h2>
      {waiting.length === 0 ? (
        <p className="text-sm text-muted-foreground">{shared.t('admin.claims.noneWaiting')}</p>
      ) : null}
      {waiting.map((claim) => (
        <Card key={claim.claimId} className={`flex flex-col gap-3 p-4 ${stateEdge(claim.state)}`}>
          <ClaimLine {...shared} claim={claim} who={who(claim)} />
          {canDecide ? <ClaimDecision {...shared} claim={claim} /> : null}
        </Card>
      ))}
      <h2 className="text-lg font-semibold">{shared.t('admin.claims.recent')}</h2>
      {others.length === 0 ? (
        <p className="text-sm text-muted-foreground">{shared.t('admin.claims.noneRecent')}</p>
      ) : null}
      {others.map((claim) => (
        <Card key={claim.claimId} className={`p-4 ${stateEdge(claim.state)}`}>
          <ClaimLine {...shared} claim={claim} who={who(claim)} />
        </Card>
      ))}
    </section>
  );
};

const TypeChange = ({ t, back, type }: Shared & { readonly type: ClaimTypeView }): ReactNode => (
  <details className="w-full text-sm">
    <summary className="cursor-pointer text-muted-foreground">{t('admin.claims.change')}</summary>
    <form action={changeClaimType} className="mt-2 flex flex-col gap-2">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="claimTypeId" value={type.claimTypeId} />
      <input type="hidden" name="expectedVersion" value={String(type.version)} />
      <ClaimSteps t={t} steps={type.approvalSteps} />
      <CheckboxInput
        name="attachmentRequired"
        label={t('admin.claims.documentRequired')}
        defaultChecked={type.attachmentRequired}
      />
      <CheckboxInput name="active" label={t('admin.claims.active')} defaultChecked={type.active} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">
          {t('admin.leaveSteps.save')}
        </Button>
        <CancelChange label={t('admin.confirmDelete.cancel')} />
      </div>
    </form>
  </details>
);

/**
 * "Delete" on a claim type (owner, 14 Dec 2026). The type is switched off: claims already made with
 * it stay, nobody can ask for it again, and it moves to "Deleted" where it can be brought back.
 */
const TypeDelete = ({ t, back, type }: Shared & { readonly type: ClaimTypeView }): ReactNode => (
  <ConfirmDelete
    action={setClaimTypeActive}
    fields={{ back, claimTypeId: type.claimTypeId, expectedVersion: String(type.version) }}
    label={t('admin.claims.delete')}
    title={t('admin.claims.deleteTitle')}
    message={t('admin.claims.deleteHint')}
    confirm={t('admin.confirmDelete.yes')}
    cancel={t('admin.confirmDelete.cancel')}
  />
);

const chainOf = (t: Translate, steps: readonly string[]): ReactNode => (
  <StepChain
    steps={steps.map((step) => t(`admin.leaveSteps.step.${step}`))}
    label={t('admin.flows.steps')}
    start={t('admin.flows.employeeAsks')}
    done={t('admin.flows.done')}
  />
);

/** A claim type in the Approval workflows look (owner, 14 Dec 2026), with Change and Delete. */
const TypeRow = ({
  type,
  canManage,
  ...shared
}: Shared & { readonly type: ClaimTypeView; readonly canManage: boolean }): ReactNode => {
  const { t } = shared;
  const live = canManage && type.active;
  return (
    <FlowRow
      muted={!type.active}
      title={type.name[shared.language] || type.name.en}
      lines={[
        `${t(`admin.claims.kind.${type.kind}`)} · ${type.code}`,
        ...(type.attachmentRequired ? [t('admin.claims.documentRequired')] : []),
        ...(type.active ? [] : [t('admin.claims.deleted')]),
      ]}
      chain={chainOf(t, type.approvalSteps)}
      actions={
        !canManage ? null : type.active ? (
          <TypeDelete {...shared} type={type} />
        ) : (
          <InlineAction
            action={setClaimTypeActive}
            back={shared.back}
            fields={{
              claimTypeId: type.claimTypeId,
              expectedVersion: String(type.version),
              active: 'on',
            }}
            label={t('admin.claims.bringBack')}
            variant="outline"
          />
        )
      }
      below={live ? <TypeChange {...shared} type={type} /> : null}
    />
  );
};

export const ClaimTypes = ({
  types,
  canManage,
  ...shared
}: Shared & {
  readonly types: readonly ClaimTypeView[];
  readonly canManage: boolean;
}): ReactNode => {
  const live = types.filter((type) => type.active);
  const deleted = types.filter((type) => !type.active);
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{shared.t('admin.claims.types')}</h2>
      {canManage ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p className="text-muted-foreground">{shared.t('admin.claims.typesLead')}</p>
          <InlineAction
            action={addUsualClaimTypes}
            back={shared.back}
            fields={{}}
            label={shared.t('admin.claims.addUsual')}
            variant="outline"
          />
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">{shared.t('admin.claims.typesLead')}</p>
      )}
      {live.length === 0 ? (
        <p className="text-sm text-muted-foreground">{shared.t('admin.claims.noTypes')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {live.map((type) => (
            <TypeRow key={type.claimTypeId} {...shared} type={type} canManage={canManage} />
          ))}
        </ul>
      )}
      {deleted.length === 0 ? null : (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            {`${shared.t('admin.claims.deletedTypes')} (${String(deleted.length)})`}
          </summary>
          <ul className="mt-2 flex flex-col gap-3">
            {deleted.map((type) => (
              <TypeRow key={type.claimTypeId} {...shared} type={type} canManage={canManage} />
            ))}
          </ul>
        </details>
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
