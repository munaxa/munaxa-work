import type { ReactNode } from 'react';
import type { EmploymentView } from '@work/employment/contracts';

import { AddLoginCard } from '../access/login-sections';
import type { loadEmploymentLogin } from '../access/sign-ins';
import { RehireLoginCard, type loadRehireSource } from '../access/rehire-login';
import { CustodySection } from '../employment/record-assets';
import type { EmployeeRecord } from '../employment/record-api';
import { AssetsSection, CareerSection, RelationsSection } from '../employment/record-governance';
import { ContractsSection, PlacementSection } from '../employment/record-identity';
import { LettersSection } from '../employment/record-letters';
import type { recordTranslator } from '../employment/record-locale';
import {
  AttendanceSection,
  DocumentsSection,
  LeaveSection,
  LearningSection,
} from '../employment/record-operations';
import { EmploymentSummary } from '../employment/record-summary';
import { StandInNotes, type StandInNote } from '../employment/record-stand-ins';
import { ManageEmployment, type ManageChoices } from '../employment/manage';
import { EmploymentGrade } from '../grades/employment-grade';
import type { GradeView } from '../grades/grades-api';
import { StatutoryLink } from '../payroll/statutory-form';
import type { Language, Translate } from '../shell/locale';
import { Panel } from '../shell/page-parts';
import { SidePanel } from '../shell/side-panel';
import type { SessionProfile } from '../shell/session-profile';

import type { EmployeeJob } from './employee-jobs';
import type { PersonTab } from './person-tabs';

/**
 * The tabs of the one employee page that are about the job (owner 22 Dec 2026): what used to be
 * the separate job page, now on the person's own page. The sections are the job record's own; only
 * where they sit changed.
 */

export interface JobTabProps {
  readonly t: Translate;
  readonly rt: ReturnType<typeof recordTranslator>;
  readonly language: Language;
  readonly reader: SessionProfile | undefined;
  readonly back: string;
  readonly job: EmployeeJob;
  readonly employment: EmploymentView;
  readonly record: EmployeeRecord;
  readonly choices: ManageChoices;
  readonly login: Awaited<ReturnType<typeof loadEmploymentLogin>>;
  readonly rehire: Awaited<ReturnType<typeof loadRehireSource>>;
  readonly standIns: readonly StandInNote[];
  /** The company's staff grades (owner, 28 Dec 2026); empty off the Job tab. */
  readonly grades: readonly GradeView[];
}

/**
 * The job description, read only (owner 22 Dec 2026: "it should come from the position"; never
 * typed per employee). Pasted once in Settings > Company structure > Positions.
 */
export const JobDescription = ({
  t,
  language,
  job,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly job: EmployeeJob;
}): ReactNode => (
  // Under the contracts, as a button that opens the text in a panel (owner, 22 Dec 2026).
  <Panel icon="fileUser" title={t('admin.personJob.description')}>
    {job.position === undefined ? null : (
      <p className="text-sm text-muted-foreground">
        {t('admin.personJob.fromPosition').replace('{position}', job.position)}
      </p>
    )}
    {job.description === undefined ? (
      <p className="text-sm text-muted-foreground">
        {t('admin.personJob.noDescription')}{' '}
        <a
          className="underline underline-offset-4"
          href={`/organization?view=positions&lang=${language}`}
        >
          {t('admin.personJob.addDescription')}
        </a>
      </p>
    ) : (
      <div>
        <SidePanel
          wide
          size="md"
          label={t('admin.personJob.open')}
          title={job.position ?? t('admin.personJob.description')}
          closeLabel={t('admin.personJob.close')}
        >
          <div className="text-sm leading-7 whitespace-pre-line">
            <bdi>{job.description}</bdi>
          </div>
        </SidePanel>
      </div>
    )}
  </Panel>
);

const JobTab = (props: JobTabProps): ReactNode => (
  <>
    <StandInNotes t={props.rt} notes={props.standIns} />
    <EmploymentSummary t={props.rt} language={props.language} record={props.record} />
    {/* The staff grade (owner, 28 Dec 2026). */}
    <EmploymentGrade
      t={props.t}
      language={props.language}
      employment={props.employment}
      grades={props.grades}
      profile={props.reader}
      back={props.back}
    />
    <PlacementSection t={props.rt} language={props.language} record={props.record} />
    <ContractsSection t={props.rt} record={props.record} />
    {/* Under the contracts (owner, 22 Dec 2026). */}
    <JobDescription t={props.t} language={props.language} job={props.job} />
    <ManageEmployment
      t={props.t}
      employment={props.employment}
      profile={props.reader}
      back={props.back}
      choices={props.choices}
    />
  </>
);

/** The sign-in of the job, its relations, assets, career and learning. */
const MoreTab = (props: JobTabProps): ReactNode => (
  <>
    {/* A rehired person's login from their old job moves here (owner pick 10 Dec 2026). */}
    {props.rehire === undefined ? (
      <AddLoginCard
        t={props.t}
        language={props.language}
        employment={props.employment}
        profile={props.reader}
        login={props.login}
        back={props.back}
      />
    ) : (
      <RehireLoginCard
        t={props.t}
        employmentId={props.employment.employmentId}
        source={props.rehire}
        back={props.back}
      />
    )}
    <RelationsSection t={props.rt} record={props.record} />
    <AssetsSection t={props.rt} record={props.record} />
    <CareerSection t={props.rt} record={props.record} />
    <LearningSection t={props.rt} record={props.record} />
  </>
);

export const JobTabBody = ({
  tab,
  ...props
}: JobTabProps & { readonly tab: PersonTab }): ReactNode => {
  const { rt, language, record } = props;
  switch (tab) {
    case 'attendance':
      return <AttendanceSection t={rt} record={record} />;
    case 'leave':
      return <LeaveSection t={rt} language={language} record={record} />;
    case 'documents':
      return (
        <>
          <DocumentsSection t={rt} language={language} record={record} />
          <LettersSection t={rt} language={language} record={record} />
          <CustodySection t={rt} language={language} record={record} />
        </>
      );
    case 'more':
      return <MoreTab {...props} />;
    default:
      return <JobTab {...props} />;
  }
};

/** The way to the job's Jordan payroll profile and bank account, on the Pay tab. */
export const PayrollProfileLink = ({
  t,
  language,
  employmentId,
  reader,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly employmentId: string;
  readonly reader: SessionProfile | undefined;
}): ReactNode => (
  <StatutoryLink t={t} language={language} employmentId={employmentId} grants={reader?.grants} />
);
