import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { createShift } from '../../../../attendance/definition-actions';
import {
  BilingualInput,
  FieldRow,
  FormCard,
  ReadOnlyNote,
  SelectInput,
  TextInput,
} from '../../../../shell/form-kit';
import { FormPage } from '../../../../shell/form-page';
import type { Language, Translate } from '../../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../../shell/page-context';
import { holds } from '../../../../shell/session-profile';

export const metadata: Metadata = { title: 'New shift' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const KINDS = ['fixed', 'flexible', 'night'] as const;

const GraceFields = ({ t }: { readonly t: Translate }): ReactNode => (
  <FieldRow>
    <TextInput
      name="graceInMinutes"
      type="number"
      inputMode="numeric"
      label={t('admin.shiftForm.graceIn')}
      hint={t('admin.shiftForm.graceInHint')}
      defaultValue="10"
    />
    <TextInput
      name="graceOutMinutes"
      type="number"
      inputMode="numeric"
      label={t('admin.shiftForm.graceOut')}
      hint={t('admin.shiftForm.graceOutHint')}
      defaultValue="0"
    />
  </FieldRow>
);

const ShiftFields = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => (
  <>
    <BilingualInput name="name" label={t('admin.shiftForm.name')} language={language} />
    <SelectInput
      name="kind"
      label={t('admin.shiftForm.kind')}
      choices={KINDS.map((kind) => ({ value: kind, label: t(`admin.shiftForm.kinds.${kind}`) }))}
      required
      defaultValue="fixed"
      hint={t('admin.shiftForm.kindHint')}
    />
    <FieldRow>
      <TextInput
        name="startLocal"
        type="time"
        label={t('admin.shiftForm.start')}
        required
        defaultValue="08:00"
      />
      <TextInput
        name="endLocal"
        type="time"
        label={t('admin.shiftForm.end')}
        required
        defaultValue="16:00"
      />
    </FieldRow>
    <FieldRow>
      <TextInput
        name="breakStart"
        type="time"
        label={t('admin.shiftForm.breakStart')}
        hint={t('admin.shiftForm.breakHint')}
      />
      <TextInput name="breakEnd" type="time" label={t('admin.shiftForm.breakEnd')} />
    </FieldRow>
    <GraceFields t={t} />
  </>
);

/**
 * New shift (owner pick 10 Dec 2026, "Build both forms"): a name in both languages, its hours, an
 * unpaid break if it has one, and the minutes of grace before someone counts as late or early. It
 * is published when saved, so it can go on a rota straight away.
 */
const NewShiftPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/attendance/shifts/new', searchParams);
  const { language, t, profile, back } = context;

  return (
    <FormPage
      language={language}
      backHref={`/attendance?view=setup&lang=${language}`}
      backLabel={t('admin.shiftForm.back')}
      title={t('admin.shiftForm.title')}
      lead={t('admin.shiftForm.lead')}
      flash={context.flash}
    >
      {holds(profile, 'attendance.schedule.manage') ? (
        <FormCard
          title={t('admin.shiftForm.details')}
          action={createShift}
          back={back}
          submitLabel={t('admin.shiftForm.submit')}
        >
          <input type="hidden" name="lang" value={language} />
          <ShiftFields t={t} language={language} />
        </FormCard>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default NewShiftPage;
