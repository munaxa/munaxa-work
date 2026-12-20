import { Button, Field, Input, Select, Textarea } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { raiseClaim } from '../app/claim-actions';
import { named, type Language, type Translate } from '../shell/locale';
import { Empty } from '../shell/page-parts';
import type { ClaimTypeView } from './views';
import { DateField } from '../shell/calendar';

/** The three kinds of claim the forms offer (work from home since 8 Dec 2026). */
export type ClaimKindShown = 'overtime' | 'expense' | 'remote_work';

/**
 * Claiming overtime, a reimbursement, or a day of work from home (ADR-0087). The type, the day, then the times and project
 * for overtime or the amount for an expense, a document such as a receipt, and a note. Whose claim
 * it is was settled when the reader signed in.
 */
export const ClaimForm = ({
  kind,
  types,
  t,
  language,
}: {
  readonly kind: ClaimKindShown;
  readonly types: readonly ClaimTypeView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const offered = types.filter((type) => type.kind === kind);

  if (offered.length === 0) {
    return (
      <Empty icon={kind === 'remote_work' ? 'laptop' : 'fileText'}>{t('claims.noTypes')}</Empty>
    );
  }
  return (
    <form action={raiseClaim} className="flex flex-col gap-4">
      <input type="hidden" name="lang" value={language} />
      <input type="hidden" name="kind" value={kind} />
      <TypeAndDate kind={kind} offered={offered} t={t} language={language} />
      <KindFields kind={kind} t={t} currency={offered[0]?.currency ?? 'JOD'} />
      <Field
        label={t('claims.document')}
        htmlFor={`${kind}-document`}
        description={t('claims.documentHint')}
      >
        <Input
          id={`${kind}-document`}
          name="document"
          type="file"
          multiple
          accept="application/pdf,image/jpeg,image/png"
        />
      </Field>
      <Field label={t(`claims.${kind}.note`)} htmlFor={`${kind}-note`}>
        <Textarea id={`${kind}-note`} name="note" maxLength={1024} rows={2} />
      </Field>
      <div className="flex justify-end">
        <Button type="submit">{t(`claims.${kind}.submit`)}</Button>
      </div>
    </form>
  );
};

const TypeAndDate = ({
  kind,
  offered,
  t,
  language,
}: {
  readonly kind: ClaimKindShown;
  readonly offered: readonly ClaimTypeView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
    <Field label={t(`claims.${kind}.type`)} htmlFor={`${kind}-type`} required>
      <Select id={`${kind}-type`} name="claimTypeId" required>
        {offered.map((type) => (
          <option key={type.claimTypeId} value={type.claimTypeId}>
            {named(type.name, language) ?? type.code}
            {type.attachmentRequired ? ` (${t('claims.documentNeeded')})` : ''}
          </option>
        ))}
      </Select>
    </Field>
    <Field label={t('claims.date')} htmlFor={`${kind}-date`} required>
      <DateField id={`${kind}-date`} name="workDate" required />
    </Field>
  </div>
);

/** Times for overtime, an amount for an expense, nothing more for a day at home. */
const KindFields = ({
  kind,
  t,
  currency,
}: {
  readonly kind: ClaimKindShown;
  readonly t: Translate;
  readonly currency: string;
}): ReactNode => {
  if (kind === 'overtime') return <OvertimeFields t={t} />;
  if (kind === 'expense') return <ExpenseFields t={t} currency={currency} />;
  return <p className="text-sm text-muted-foreground">{t('claims.remote_work.help')}</p>;
};

const OvertimeFields = ({ t }: { readonly t: Translate }): ReactNode => (
  <>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label={t('claims.fromTime')} htmlFor="overtime-start" required>
        <Input id="overtime-start" name="startTime" type="time" step={900} required />
      </Field>
      <Field label={t('claims.toTime')} htmlFor="overtime-end" required>
        <Input id="overtime-end" name="endTime" type="time" step={900} required />
      </Field>
    </div>
    <Field
      label={t('claims.project')}
      htmlFor="overtime-project"
      description={t('claims.projectHint')}
    >
      <Input id="overtime-project" name="project" maxLength={120} />
    </Field>
  </>
);

const ExpenseFields = ({
  t,
  currency,
}: {
  readonly t: Translate;
  readonly currency: string;
}): ReactNode => (
  <Field label={t('claims.amount', { currency })} htmlFor="expense-amount" required>
    <Input
      id="expense-amount"
      name="amount"
      inputMode="decimal"
      pattern="[0-9]+([.,][0-9]{1,3})?"
      required
    />
  </Field>
);
