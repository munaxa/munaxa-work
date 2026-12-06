import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';

import type { JobPerson } from '../shell/choices';
import {
  FieldRow,
  FormCard,
  InlineAction,
  SelectInput,
  TextInput,
  type Choice,
} from '../shell/form-kit';
import { JobName } from '../shell/job-name';
import type { Language, Translate } from '../shell/locale';
import { arrangeStandIn, withdrawStandIn } from './stand-in-actions';

/**
 * Approvers' stand-ins (owner ask and decision, 6 Dec 2026). While the dates last, the stand-in
 * decides the direct manager's step on leave and claims for the absent manager's team, in the app
 * and the employee portal, under "My team". Their own request still goes to their own manager.
 */

export interface StandInView {
  readonly delegationId: string;
  readonly approverEmploymentId?: string;
  readonly standInEmploymentId?: string;
  readonly effectiveFrom: string;
  readonly effectiveTo: string;
  readonly status: string;
  readonly reason: string;
  readonly version: number;
}

interface Props {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
}

const DAY_MS = 86_400_000;

/** The first and last whole day covered, as HR typed them. */
export const coveredDays = (
  cover: StandInView,
): { readonly from: string; readonly to: string } => ({
  from: cover.effectiveFrom.slice(0, 10),
  to: new Date(new Date(cover.effectiveTo).getTime() - DAY_MS).toISOString().slice(0, 10),
});

/** People who still work here, by name then number, as choices. */
export const standInChoices = (people: readonly JobPerson[], language: Language): Choice[] => {
  const collator = new Intl.Collator(language, { numeric: true, sensitivity: 'base' });
  return people
    .filter((person) => !person.ended)
    .map((person) => ({
      value: person.employmentId,
      label: person.name === undefined ? person.number : `${person.name} · ${person.number}`,
    }))
    .sort((a, b) => collator.compare(a.label, b.label));
};

const Person = ({
  id,
  jobs,
}: {
  readonly id: string | undefined;
  readonly jobs: ReadonlyMap<string, JobPerson>;
}): ReactNode => (id === undefined ? '—' : <JobName job={jobs.get(id)} employmentId={id} />);

const StandInRow = ({
  t,
  back,
  cover,
  jobs,
  canChange,
}: Omit<Props, 'language'> & {
  readonly cover: StandInView;
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly canChange: boolean;
}): ReactNode => {
  const days = coveredDays(cover);
  return (
    <tr className="border-t align-top">
      <td className="py-2">
        <Person id={cover.approverEmploymentId} jobs={jobs} />
      </td>
      <td className="py-2">
        <Person id={cover.standInEmploymentId} jobs={jobs} />
      </td>
      <td className="py-2">
        <bdi>{days.from}</bdi> – <bdi>{days.to}</bdi>
      </td>
      <td className="py-2">{cover.reason}</td>
      <td className="py-2 text-end">
        {canChange ? (
          <InlineAction
            action={withdrawStandIn}
            back={back}
            fields={{ delegationId: cover.delegationId, expectedVersion: String(cover.version) }}
            label={t('admin.standIns.withdraw')}
          />
        ) : null}
      </td>
    </tr>
  );
};

export const StandInList = ({
  t,
  back,
  covers,
  jobs,
  canChange,
}: Omit<Props, 'language'> & {
  readonly covers: readonly StandInView[];
  readonly jobs: ReadonlyMap<string, JobPerson>;
  readonly canChange: boolean;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <h2 className="text-lg font-medium">{t('admin.standIns.current')}</h2>
    {covers.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('admin.standIns.none')}</p>
    ) : (
      <table className="w-full text-sm">
        <thead className="text-start text-muted-foreground">
          <tr>
            <th className="py-2 text-start font-medium">{t('admin.standIns.approver')}</th>
            <th className="py-2 text-start font-medium">{t('admin.standIns.standIn')}</th>
            <th className="py-2 text-start font-medium">{t('admin.standIns.dates')}</th>
            <th className="py-2 text-start font-medium">{t('admin.standIns.reason')}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {covers.map((cover) => (
            <StandInRow key={cover.delegationId} {...{ t, back, cover, jobs, canChange }} />
          ))}
        </tbody>
      </table>
    )}
  </Card>
);

export const StandInForm = ({
  t,
  language,
  back,
  people,
  today,
}: Props & { readonly people: readonly JobPerson[]; readonly today: string }): ReactNode => {
  const choices = standInChoices(people, language);
  return (
    <FormCard
      title={t('admin.standIns.add')}
      description={t('admin.standIns.addLead')}
      action={arrangeStandIn}
      back={back}
      submitLabel={t('admin.standIns.save')}
    >
      <FieldRow>
        <SelectInput
          name="approverEmploymentId"
          label={t('admin.standIns.approver')}
          choices={choices}
          required
          placeholder={t('admin.standIns.pick')}
        />
        <SelectInput
          name="standInEmploymentId"
          label={t('admin.standIns.standIn')}
          choices={choices}
          required
          placeholder={t('admin.standIns.pick')}
        />
      </FieldRow>
      <FieldRow>
        <TextInput
          name="fromDate"
          type="date"
          label={t('admin.standIns.from')}
          required
          defaultValue={today}
        />
        <TextInput
          name="toDate"
          type="date"
          label={t('admin.standIns.to')}
          required
          defaultValue={today}
        />
      </FieldRow>
      <TextInput
        name="reason"
        label={t('admin.standIns.reason')}
        required
        maxLength={200}
        hint={t('admin.standIns.reasonHint')}
      />
      <p className="text-xs text-muted-foreground">{t('admin.standIns.managerRole')}</p>
    </FormCard>
  );
};
