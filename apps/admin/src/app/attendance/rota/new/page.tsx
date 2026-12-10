import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import type { ShiftView } from '@work/attendance/contracts';

import { createRota } from '../../../../attendance/definition-actions';
import { apiRead } from '../../../../shell/api-request';
import { jobPeople, type JobPerson } from '../../../../shell/choices';
import {
  BilingualInput,
  CheckboxInput,
  FormCard,
  ReadOnlyNote,
  SelectInput,
  TextInput,
  type Choice,
} from '../../../../shell/form-kit';
import { FormPage } from '../../../../shell/form-page';
import type { Language, Translate } from '../../../../shell/locale';
import { pageContext, today, type SearchParameters } from '../../../../shell/page-context';
import { holds } from '../../../../shell/session-profile';

export const metadata: Metadata = { title: 'New rota' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

const WEEKS = [1, 2, 3, 4] as const;

/** Days in the cycle from the address: a whole number of weeks, one week when none. */
const cycleOf = (value: string | undefined): number => {
  const weeks = Number.parseInt(value ?? '1', 10);
  return WEEKS.includes(weeks as (typeof WEEKS)[number]) ? weeks * 7 : 7;
};

/** The coming Sunday (today when it is one), the first working day of a Jordanian week. */
const nextSunday = (): string => {
  const date = new Date(`${today()}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + ((7 - date.getUTCDay()) % 7));
  return date.toISOString().slice(0, 10);
};

const CycleChoice = ({
  t,
  language,
  days,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly days: number;
}): ReactNode => (
  <nav aria-label={t('admin.rotaForm.cycle')} className="flex flex-wrap items-center gap-2 text-sm">
    <span className="font-medium">{t('admin.rotaForm.cycle')}</span>
    {WEEKS.map((weeks) => (
      <a
        key={weeks}
        href={`/attendance/rota/new?weeks=${String(weeks)}&lang=${language}`}
        aria-current={weeks * 7 === days ? 'page' : undefined}
        className={`rounded-full px-4 py-1.5 font-semibold ${
          weeks * 7 === days
            ? 'bg-primary text-primary-foreground'
            : 'work-tone-rose text-[var(--work-ink)]'
        }`}
      >
        {t('admin.rotaForm.weeks').replace('{weeks}', String(weeks))}
      </a>
    ))}
  </nav>
);

const DayFields = ({
  t,
  days,
  shifts,
}: {
  readonly t: Translate;
  readonly days: number;
  readonly shifts: readonly Choice[];
}): ReactNode => (
  <fieldset className="flex flex-col gap-3">
    <legend className="text-sm font-medium">{t('admin.rotaForm.days')}</legend>
    <p className="text-sm text-muted-foreground">{t('admin.rotaForm.daysHint')}</p>
    <div className="grid gap-3 sm:grid-cols-2">
      {Array.from({ length: days }, (_, position) => (
        <SelectInput
          key={position}
          name={`day.${String(position)}`}
          label={t('admin.rotaForm.day').replace('{day}', String(position + 1))}
          choices={shifts}
          placeholder={t('admin.rotaForm.rest')}
          {...(position % 7 < 5 && shifts[0] !== undefined
            ? { defaultValue: shifts[0].value }
            : {})}
        />
      ))}
    </div>
  </fieldset>
);

const PeopleField = ({
  t,
  people,
}: {
  readonly t: Translate;
  readonly people: readonly JobPerson[];
}): ReactNode => (
  <fieldset className="flex flex-col gap-2">
    <legend className="text-sm font-medium">{t('admin.rotaForm.people')}</legend>
    <p className="text-sm text-muted-foreground">{t('admin.rotaForm.peopleHint')}</p>
    <div className="flex max-h-72 flex-col gap-2 overflow-y-auto rounded-lg border border-border p-3">
      {people.map((person) => (
        <CheckboxInput
          key={person.employmentId}
          name="people"
          value={person.employmentId}
          label={person.name === undefined ? person.number : `${person.name} (${person.number})`}
        />
      ))}
    </div>
  </fieldset>
);

/**
 * New rota (owner pick 10 Dec 2026, "Build both forms"): a name, how many weeks before it repeats,
 * the shift of each day (an empty day is a rest day), the date it starts, and who works it. It is
 * published when saved and the chosen people are put on it from the start date.
 */
const NewRotaPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/attendance/rota/new', searchParams);
  const { language, t, profile } = context;
  const can = holds(profile, 'attendance.schedule.manage');
  const days = cycleOf(context.parameter('weeks'));
  const [shifts, people] = can
    ? await Promise.all([apiRead<readonly ShiftView[]>('/attendance/shifts'), jobPeople(language)])
    : [undefined, []];
  const choices = (shifts ?? [])
    .filter((shift) => shift.status === 'published')
    .map((shift) => ({
      value: shift.shiftId,
      label: `${shift.name[language]} (${shift.startLocal}–${shift.endLocal})`,
    }));

  return (
    <FormPage
      language={language}
      backHref={`/attendance?view=setup&lang=${language}#rotas`}
      backLabel={t('admin.shiftForm.back')}
      title={t('admin.rotaForm.title')}
      lead={t('admin.rotaForm.lead')}
      flash={context.flash}
    >
      {can ? (
        <FormCard
          title={t('admin.rotaForm.details')}
          action={createRota}
          back={`/attendance/rota/new?weeks=${String(days / 7)}&lang=${language}`}
          submitLabel={t('admin.rotaForm.submit')}
        >
          <input type="hidden" name="lang" value={language} />
          <input type="hidden" name="cycleLengthDays" value={String(days)} />
          <BilingualInput name="name" label={t('admin.rotaForm.name')} language={language} />
          <CycleChoice t={t} language={language} days={days} />
          <TextInput
            name="cycleAnchorDate"
            type="date"
            label={t('admin.rotaForm.start')}
            required
            defaultValue={nextSunday()}
            hint={t('admin.rotaForm.startHint')}
          />
          <DayFields t={t} days={days} shifts={choices} />
          <PeopleField t={t} people={people.filter((person) => !person.ended)} />
        </FormCard>
      ) : (
        <ReadOnlyNote language={language} />
      )}
    </FormPage>
  );
};

export default NewRotaPage;
