import type { ReactNode } from 'react';
import type { CompensationSetupChangeView } from '@work/compensation/contracts';

import type { Choice } from '../shell/form-kit';
import { holds, type SessionProfile } from '../shell/session-profile';

import { AllowanceForm } from './allowance-form';
import type { CompensationForDisplay } from './api';
import { ComponentsSection, HistorySection, ImportsSection, PlansSection } from './configuration';
import { GradesSection } from './grade-forms';
import type { translator } from './locale';
import { AddPayItem } from './pay-item-form';
import { SalaryImport } from './salary-import';
import { importWords } from './salary-import-words';
import { SetupChangesSection } from './setup-changes';
import { PaySetupCard } from './setup-forms';
import { setupHref, type SetupPart } from './views';

/**
 * The parts of Settings › Pay that Compensation keeps (owner, 17 Dec 2026, pick B), one at a time
 * under tabs. Owner test 20 Dec 2026: Pay items gets "+ Add a pay item", Salary structures becomes
 * salary grades with their forms, Imports gets the template and the import.
 */

type Translate = (key: string) => string;

export interface PartData {
  readonly t: ReturnType<typeof translator>;
  readonly admin: Translate;
  readonly language: 'en' | 'ar';
  readonly compensation: CompensationForDisplay;
  readonly people: ReadonlyMap<string, string>;
  readonly actors: ReadonlyMap<string, string>;
  readonly changes: readonly CompensationSetupChangeView[];
  readonly jobs: readonly Choice[];
  readonly profile: SessionProfile | undefined;
}

interface Change {
  readonly admin: Translate;
  readonly back: string;
}

const changeFor = (data: PartData, permission: string, back: string): Change | undefined =>
  holds(data.profile, permission) ? { admin: data.admin, back } : undefined;

const setupOf = (data: PartData) => ({
  t: data.admin,
  language: data.language,
  plans: data.compensation.plans,
  components: data.compensation.components,
  jobs: data.jobs,
  profile: data.profile,
});

const Allowances = ({ data, back }: { readonly data: PartData; readonly back: string }) => (
  <>
    <PaySetupCard {...setupOf(data)} />
    <AllowanceForm {...setupOf(data)} />
    <ComponentsSection
      t={data.t}
      language={data.language}
      components={data.compensation.components.filter((one) => one.kind === 'allowance')}
      change={changeFor(data, 'compensation.component.manage', back)}
    />
  </>
);

const Items = ({ data, back }: { readonly data: PartData; readonly back: string }) => {
  const change = changeFor(data, 'compensation.component.manage', back);
  return (
    <>
      {change === undefined ? null : (
        <div className="flex justify-end">
          <AddPayItem t={change.admin} back={change.back} />
        </div>
      )}
      <ComponentsSection
        t={data.t}
        language={data.language}
        components={data.compensation.components}
        change={change}
      />
    </>
  );
};

const History = ({ data }: { readonly data: PartData }) => (
  <>
    <SetupChangesSection
      admin={data.admin}
      language={data.language}
      actors={data.actors}
      changes={data.changes}
      components={data.compensation.components}
      plans={data.compensation.plans}
    />
    <HistorySection
      t={data.t}
      language={data.language}
      actors={data.actors}
      history={data.compensation.history}
      future={data.compensation.future}
      names={data.people}
    />
  </>
);

const Imports = ({ data }: { readonly data: PartData }) => (
  <>
    {holds(data.profile, 'compensation.import') ? (
      <SalaryImport words={importWords(data.admin)} language={data.language} />
    ) : null}
    <ImportsSection t={data.t} language={data.language} imports={data.compensation.imports} />
  </>
);

/** One part of Settings › Pay. */
export const SetupPartView = ({
  part,
  data,
}: {
  readonly part: SetupPart;
  readonly data: PartData;
}): ReactNode => {
  const back = setupHref(data.language, part);
  switch (part) {
    case 'allowances':
      return <Allowances data={data} back={back} />;
    case 'plans':
      return (
        <PlansSection
          t={data.t}
          language={data.language}
          plans={data.compensation.plans}
          change={changeFor(data, 'compensation.plan.manage', back)}
        />
      );
    case 'structures':
      return (
        <GradesSection
          t={data.admin}
          language={data.language}
          grades={data.compensation.grades}
          steps={data.compensation.steps}
          plans={data.compensation.plans}
          canChange={holds(data.profile, 'compensation.plan.manage')}
          back={back}
        />
      );
    case 'items':
      return <Items data={data} back={back} />;
    case 'history':
      return <History data={data} />;
    default:
      return <Imports data={data} />;
  }
};
