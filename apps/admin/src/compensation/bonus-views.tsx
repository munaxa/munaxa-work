import type { ReactNode } from 'react';
import { Alert, Button, Card } from '@munaxa/ui';

import type { Choice } from '../shell/form-kit';
import { FieldRow, SelectInput, TextInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { defineBonusItem, sendBonus } from './bonus-actions';
import { bonusQueryOf, moneyText, type BonusPreview, type BonusRequest } from './bonus';

/**
 * The two views of "Add a bonus" (owner, 13 Dec 2026): what HR fills in, then every person's
 * amount before anything is sent. Both are plain forms: the first a GET to this page, the second
 * the server action that records each bonus for a second person to approve.
 */

const Radio = ({
  name,
  value,
  label,
  checked,
}: {
  readonly name: string;
  readonly value: string;
  readonly label: string;
  readonly checked: boolean;
}): ReactNode => (
  <label className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm has-[:checked]:border-[#5b1a2b] has-[:checked]:bg-[#f6eef1]">
    <input type="radio" name={name} value={value} defaultChecked={checked} />
    {label}
  </label>
);

const Step = ({
  number,
  title,
  children,
}: {
  readonly number: number;
  readonly title: string;
  readonly children: ReactNode;
}): ReactNode => (
  <fieldset className="flex flex-col gap-3">
    <legend className="mb-2 flex items-center gap-2 text-base font-semibold">
      <span className="inline-flex size-6 items-center justify-center rounded-full bg-[#3b0d22] text-xs text-white">
        {number}
      </span>
      {title}
    </legend>
    {children}
  </fieldset>
);

export interface BonusFormProps {
  readonly t: Translate;
  readonly language: Language;
  readonly request: BonusRequest | undefined;
  readonly departments: readonly Choice[];
  readonly employees: readonly Choice[];
  readonly items: readonly Choice[];
  readonly today: string;
}

const WhoStep = ({ t, request, departments, employees }: BonusFormProps): ReactNode => {
  const scope = request?.scope ?? 'company';
  return (
    <Step number={1} title={t('admin.bonus.who')}>
      <div className="flex flex-wrap gap-2">
        {(['company', 'department', 'person'] as const).map((one) => (
          <Radio
            key={one}
            name="scope"
            value={one}
            label={t(`admin.bonus.scope.${one}`)}
            checked={scope === one}
          />
        ))}
      </div>
      <FieldRow>
        <SelectInput
          name="unit"
          label={t('admin.bonus.department')}
          choices={departments}
          placeholder={t('admin.bonus.chooseDepartment')}
          {...(request?.unitId === undefined ? {} : { defaultValue: request.unitId })}
        />
        <SelectInput
          name="employee"
          label={t('admin.bonus.employee')}
          choices={employees}
          placeholder={t('admin.bonus.chooseEmployee')}
          {...(request?.employmentId === undefined ? {} : { defaultValue: request.employmentId })}
        />
      </FieldRow>
    </Step>
  );
};

const HowMuchStep = ({ t, request }: BonusFormProps): ReactNode => (
  <Step number={2} title={t('admin.bonus.howMuch')}>
    <div className="flex flex-wrap gap-2">
      <Radio
        name="mode"
        value="times"
        label={t('admin.bonus.mode.times')}
        checked={request?.mode !== 'fixed'}
      />
      <Radio
        name="mode"
        value="fixed"
        label={t('admin.bonus.mode.fixed')}
        checked={request?.mode === 'fixed'}
      />
    </div>
    <FieldRow>
      <TextInput
        name="times"
        label={t('admin.bonus.times')}
        hint={t('admin.bonus.timesHint')}
        inputMode="decimal"
        dir="ltr"
        {...(request?.times === undefined ? {} : { defaultValue: request.times })}
      />
      <TextInput
        name="amount"
        label={t('admin.bonus.amount')}
        hint={t('admin.bonus.amountHint')}
        inputMode="decimal"
        dir="ltr"
        {...(request?.amount === undefined ? {} : { defaultValue: request.amount })}
      />
    </FieldRow>
    <p className="text-sm font-medium">{t('admin.bonus.basis')}</p>
    <div className="flex flex-wrap gap-2">
      <Radio
        name="basis"
        value="basic"
        label={t('admin.bonus.basisBasic')}
        checked={request?.basis !== 'fixed'}
      />
      <Radio
        name="basis"
        value="fixed"
        label={t('admin.bonus.basisFixed')}
        checked={request?.basis === 'fixed'}
      />
    </div>
  </Step>
);

const WhenStep = ({ t, request, items, today }: BonusFormProps): ReactNode => (
  <Step number={3} title={t('admin.bonus.when')}>
    <FieldRow>
      <TextInput
        name="payableOn"
        type="date"
        label={t('admin.bonus.payableOn')}
        hint={t('admin.bonus.payableOnHint')}
        defaultValue={request?.payableOn ?? today}
        required
      />
      <SelectInput
        name="componentId"
        label={t('admin.bonus.item')}
        choices={items}
        required
        {...(items[0] === undefined
          ? {}
          : { defaultValue: request?.componentId ?? items[0].value })}
      />
    </FieldRow>
    <TextInput
      name="note"
      label={t('admin.bonus.note')}
      hint={t('admin.bonus.noteHint')}
      maxLength={200}
      {...(request?.note === undefined ? {} : { defaultValue: request.note })}
    />
  </Step>
);

/** The company has no one-time pay item yet: make one first, taxed as Jordan law says. */
const NoItem = ({ t, language }: Pick<BonusFormProps, 't' | 'language'>): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-semibold">{t('admin.bonus.noItem')}</h2>
    <p className="text-sm text-muted-foreground">{t('admin.bonus.noItemLead')}</p>
    <form action={defineBonusItem} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="back" value={`/compensation/bonus?lang=${language}`} />
      <SelectInput
        name="treatment"
        label={t('admin.bonus.treatment')}
        choices={[
          { value: 'jo.variable_bonus', label: t('admin.bonus.treatments.variable') },
          { value: 'jo.annual_grant', label: t('admin.bonus.treatments.annual') },
        ]}
        defaultValue="jo.variable_bonus"
        required
      />
      <Button type="submit">{t('admin.bonus.makeItem')}</Button>
    </form>
  </Card>
);

export const BonusForm = (props: BonusFormProps): ReactNode => {
  const { t, language, items } = props;
  if (items.length === 0) return <NoItem t={t} language={language} />;
  return (
    <Card className="p-6">
      <form method="get" action="/compensation/bonus" className="flex flex-col gap-6">
        <input type="hidden" name="lang" value={language} />
        <input type="hidden" name="step" value="preview" />
        <WhoStep {...props} />
        <HowMuchStep {...props} />
        <WhenStep {...props} />
        <div className="flex justify-end">
          <Button type="submit">{t('admin.bonus.workOut')}</Button>
        </div>
      </form>
    </Card>
  );
};

// The amounts, before sending -----------------------------------------------------------------------

const PreviewRows = ({
  t,
  preview,
}: {
  readonly t: Translate;
  readonly preview: BonusPreview;
}): ReactNode => (
  <tbody>
    {preview.lines.map((line) => (
      <tr key={line.employee.employmentId} className="border-t border-border">
        <td className="px-3 py-2 tabular-nums">{line.employee.number}</td>
        <td className="px-3 py-2">{line.employee.name ?? ''}</td>
        <td className="px-3 py-2">{line.employee.department ?? ''}</td>
        <td className="px-3 py-2 text-end tabular-nums">
          {moneyText(line.baseMinor, preview.exponent)}
        </td>
        <td className="px-3 py-2 text-end font-semibold tabular-nums">
          {line.amountMinor === undefined ? (
            <span className="font-normal text-muted-foreground">{t('admin.bonus.noSalary')}</span>
          ) : (
            moneyText(line.amountMinor, preview.exponent)
          )}
        </td>
      </tr>
    ))}
  </tbody>
);

const SendForm = ({
  t,
  language,
  request,
  count,
  batch,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly request: BonusRequest;
  readonly count: number;
  readonly batch: string;
}): ReactNode => {
  const query = bonusQueryOf(request);
  return (
    <form action={sendBonus} className="flex flex-wrap items-center justify-end gap-2">
      <input type="hidden" name="back" value={`/compensation/bonus?lang=${language}&${query}`} />
      <input type="hidden" name="lang" value={language} />
      <input type="hidden" name="batch" value={batch} />
      {[...new URLSearchParams(query).entries()].map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <a
        href={`/compensation/bonus?lang=${language}&${query}`}
        className="inline-flex items-center rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-muted"
      >
        {t('admin.bonus.change')}
      </a>
      <Button type="submit" disabled={count === 0}>
        {t('admin.bonus.send').replace('{count}', String(count))}
      </Button>
    </form>
  );
};

export const BonusPreviewView = ({
  t,
  language,
  request,
  preview,
  batch,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly request: BonusRequest;
  readonly preview: BonusPreview;
  readonly batch: string;
}): ReactNode => {
  const paid = preview.lines.filter((line) => line.amountMinor !== undefined).length;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-[1.25fr_2fr]">
        <div className="flex flex-col gap-1 rounded-xl bg-[#3b0d22] p-6 text-white">
          <p className="text-lg font-semibold">{t('admin.bonus.total')}</p>
          <p className="font-display text-5xl tabular-nums">
            {moneyText(preview.totalMinor, preview.exponent)}
          </p>
          <p className="text-sm text-white/80">{preview.currency}</p>
        </div>
        <div className="flex flex-col justify-center gap-1 rounded-xl border border-[#e6dfe3] bg-white p-6">
          <p className="text-[15px] font-semibold text-[#1a1a1f]">{t('admin.bonus.people')}</p>
          <p className="font-display text-4xl text-[#3b0d22] tabular-nums">{paid}</p>
          <p className="text-sm text-muted-foreground">{t('admin.bonus.approvalNote')}</p>
        </div>
      </div>
      {paid < preview.lines.length ? (
        <Alert tone="warning" title={t('admin.bonus.someNoSalary')}>
          {null}
        </Alert>
      ) : null}
      <Card className="overflow-x-auto p-0">
        <table className="w-full text-sm">
          <thead className="bg-muted/60 text-start text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2 text-start">{t('admin.bonus.column.number')}</th>
              <th className="px-3 py-2 text-start">{t('admin.bonus.column.name')}</th>
              <th className="px-3 py-2 text-start">{t('admin.bonus.column.department')}</th>
              <th className="px-3 py-2 text-end">
                {t(`admin.bonus.column.base.${request.basis}`)}
              </th>
              <th className="px-3 py-2 text-end">{t('admin.bonus.column.bonus')}</th>
            </tr>
          </thead>
          <PreviewRows t={t} preview={preview} />
        </table>
      </Card>
      <SendForm t={t} language={language} request={request} count={paid} batch={batch} />
    </div>
  );
};
