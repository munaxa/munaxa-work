import { Button, Card, EmptyState, Field, Input, Select, Textarea } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { askForLeave } from '../app/actions';
import { DateField, DateRangeField } from '../shell/calendar';
import { named, type Language, type Translate } from '../shell/locale';
import { tabHref } from '../shell/portal-tabs';
import type { LeaveTypeView } from './views';

export type RequestKind = 'days' | 'hours';

/**
 * Asking for leave, in two forms (owner ask 7 Dec 2026: "annual leave should be only from date to
 * date, without hours"). Leave counted in days asks for a first and a last date and nothing else;
 * leave counted in hours asks for one date and a from and to time. Each form offers only the types
 * counted its way, so a day type can never be sent with hours.
 *
 * The note goes to HR and not to the manager, and the form says so beside the field: on a sick-leave
 * request it is close to health data (§30).
 */
export const RequestForm = ({
  types,
  kind,
  t,
  language,
}: {
  readonly types: readonly LeaveTypeView[];
  readonly kind: RequestKind;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const offered = types.filter((type) => (type.unit === 'hours') === (kind === 'hours'));

  return (
    <div className="flex flex-col gap-4">
      <KindSwitch kind={kind} t={t} language={language} />
      {offered.length === 0 ? (
        <Card className="p-4">
          <EmptyState title={t('mine.noTypes')} />
        </Card>
      ) : (
        <LeaveForm offered={offered} kind={kind} t={t} language={language} />
      )}
    </div>
  );
};

const LeaveForm = ({
  offered,
  kind,
  t,
  language,
}: {
  readonly offered: readonly LeaveTypeView[];
  readonly kind: RequestKind;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <Card className="p-4">
    <form action={askForLeave} className="flex flex-col gap-4">
      <input type="hidden" name="lang" value={language} />
      <input type="hidden" name="kind" value={kind} />
      <Field label={t('mine.type')} htmlFor="leaveTypeId" required>
        <Select id="leaveTypeId" name="leaveTypeId" required>
          {offered.map((type) => (
            <option key={type.leaveTypeId} value={type.leaveTypeId}>
              {named(type.name, language) ?? type.code}
            </option>
          ))}
        </Select>
      </Field>
      {kind === 'days' ? <DateRange t={t} /> : <HoursOnOneDay t={t} />}
      <Field label={t('mine.document')} htmlFor="document" description={t('mine.documentHint')}>
        <Input
          id="document"
          name="document"
          type="file"
          multiple
          accept="application/pdf,image/jpeg,image/png"
        />
      </Field>
      <Field label={t('mine.reason')} htmlFor="justification" description={t('mine.reasonHint')}>
        <Textarea id="justification" name="justification" maxLength={1024} rows={2} />
      </Field>
      <div>
        <Button type="submit">{t('mine.submit')}</Button>
      </div>
    </form>
  </Card>
);

/** Days off or hours off: two links, the open one marked. */
const KindSwitch = ({
  kind,
  t,
  language,
}: {
  readonly kind: RequestKind;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <nav aria-label={t('requests.kindLabel')} className="flex gap-2">
    {(['days', 'hours'] as const).map((option) => (
      <a
        key={option}
        href={`${tabHref('requests', language, '/new')}&kind=${option}`}
        aria-current={option === kind ? 'page' : undefined}
        className={`rounded-full px-4 py-2 text-sm font-semibold ${
          option === kind
            ? 'bg-primary text-primary-foreground'
            : 'border border-border bg-card text-muted-foreground hover:text-primary'
        }`}
      >
        {t(`requests.kind.${option}`)}
      </a>
    ))}
  </nav>
);

/** First day, last day, OK in one pop-up calendar (owner test, 20 Dec 2026). */
const DateRange = ({ t }: { readonly t: Translate }): ReactNode => (
  <Field label={`${t('mine.from')} – ${t('mine.to')}`} required>
    <DateRangeField
      fromName="fromDate"
      toName="toDate"
      required
      label={`${t('mine.from')} – ${t('mine.to')}`}
    />
  </Field>
);

const HoursOnOneDay = ({ t }: { readonly t: Translate }): ReactNode => (
  <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
    <Field label={t('requests.onDate')} htmlFor="fromDate" required>
      <DateField id="fromDate" name="fromDate" required />
    </Field>
    <Field label={t('mine.fromTime')} htmlFor="startTime" required>
      <Input id="startTime" name="startTime" type="time" step={900} required />
    </Field>
    <Field label={t('mine.toTime')} htmlFor="endTime" required>
      <Input id="endTime" name="endTime" type="time" step={900} required />
    </Field>
  </div>
);
