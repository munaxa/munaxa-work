import { Button, Card, EmptyState, Field, Input, Select, Textarea } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { askForLeave } from '../app/actions';
import { named, type Language, type Translate } from '../shell/locale';
import type { LeaveTypeView } from './views';

/**
 * Asking for leave. Three choices, a from and to time for leave counted in hours, an optional
 * document (a sick note, ADR-0086) and an optional note — no employee picker, because whose leave
 * it is was settled when the reader signed in.
 *
 * The note goes to HR and not to the manager, and the form says so beside the field: on a sick-leave
 * request it is close to health data (§30).
 */
export const RequestForm = ({
  types,
  t,
  language,
}: {
  readonly types: readonly LeaveTypeView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  if (types.length === 0) {
    return (
      <Card className="p-4">
        <EmptyState title={t('mine.noTypes')} />
      </Card>
    );
  }
  return (
    <Card className="p-4">
      <form action={askForLeave} className="flex flex-col gap-4">
        <input type="hidden" name="lang" value={language} />
        <Field label={t('mine.type')} htmlFor="leaveTypeId" required>
          <Select id="leaveTypeId" name="leaveTypeId" required>
            {types.map((type) => (
              <option key={type.leaveTypeId} value={type.leaveTypeId}>
                {named(type.name, language) ?? type.code}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label={t('mine.from')} htmlFor="fromDate" required>
            <Input id="fromDate" name="fromDate" type="date" required />
          </Field>
          <Field label={t('mine.to')} htmlFor="toDate" required>
            <Input id="toDate" name="toDate" type="date" required />
          </Field>
        </div>
        <HoursAndDocument t={t} />
        <Field label={t('mine.reason')} htmlFor="justification" description={t('mine.reasonHint')}>
          <Textarea id="justification" name="justification" maxLength={1024} rows={2} />
        </Field>
        <div>
          <Button type="submit">{t('mine.submit')}</Button>
        </div>
      </form>
    </Card>
  );
};

/** A from and to time for leave counted in hours, and a document such as a sick note. */
const HoursAndDocument = ({ t }: { readonly t: Translate }): ReactNode => (
  <>
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label={t('mine.fromTime')} htmlFor="startTime" description={t('mine.hoursHint')}>
        <Input id="startTime" name="startTime" type="time" step={900} />
      </Field>
      <Field label={t('mine.toTime')} htmlFor="endTime">
        <Input id="endTime" name="endTime" type="time" step={900} />
      </Field>
    </div>
    <Field label={t('mine.document')} htmlFor="document" description={t('mine.documentHint')}>
      <Input
        id="document"
        name="document"
        type="file"
        accept="application/pdf,image/jpeg,image/png"
      />
    </Field>
  </>
);
