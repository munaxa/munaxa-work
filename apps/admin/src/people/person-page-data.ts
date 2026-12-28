import { loadGrades, type GradeView } from '../grades/grades-api';
import type {
  CompensationComponentView,
  CompensationPlanView,
  PayGradeView,
} from '@work/compensation/contracts';
import type { EmploymentView } from '@work/employment/contracts';
import type { BankAccountView } from '@work/payroll/contracts';

import { loadEmploymentLogin, type EmploymentLogin } from '../access/sign-ins';
import { loadRehireSource, type RehireSource } from '../access/rehire-login';
import { loadSalaryHistory, type SalaryHistory } from '../compensation/salary-history';
import { loadEmployment, loadRecord, type EmployeeRecord } from '../employment/record-api';
import { manageChoices, type ManageChoices } from '../employment/manage';
import { loadStandInNotes, type StandInNote } from '../employment/record-stand-ins';
import { BANK_ACCOUNT_MANAGE, loadBankAccount } from '../payroll/bank-account';
import { PROFILE_READ, loadStatutoryProfile, type JordanProfile } from '../payroll/statutory';
import { apiRead } from '../shell/api-request';
import { namesAndFaces } from '../shell/choices';
import type { Language } from '../shell/locale';
import { today } from '../shell/page-context';
import { holds, type SessionProfile } from '../shell/session-profile';

import type { ManagedJob } from './manage-person';
import type { PersonTab } from './person-tabs';

/**
 * What the one employee page reads beyond the person (owner 22 Dec 2026), and only for the tab
 * in view: the job record for the job tabs, the payroll profile and bank account for Personal, the
 * salary history for Pay. Each read is the module's own, as the signed-in person.
 */

interface Paged<TItem> {
  readonly items: readonly TItem[];
}

export interface JobTabData {
  readonly employment: EmploymentView;
  readonly record: EmployeeRecord;
  readonly choices: ManageChoices;
  readonly login: EmploymentLogin | undefined;
  readonly standIns: readonly StandInNote[];
  readonly rehire: RehireSource | undefined;
  readonly grades: readonly GradeView[];
}

/** The job's sections, its manage choices, its sign-in and stand-in notes. */
export const loadJobTab = async (
  employmentId: string,
  tab: PersonTab,
  reader: SessionProfile | undefined,
  language: Language,
): Promise<JobTabData | undefined> => {
  const employment = await loadEmployment(employmentId);
  if (employment === undefined) return undefined;
  const [record, choices, login, standIns, grades] = await Promise.all([
    loadRecord(employment),
    tab === 'job'
      ? manageChoices(reader, language)
      : Promise.resolve({ units: [], positions: [], jobs: [] }),
    tab === 'more' ? loadEmploymentLogin(employmentId, reader) : Promise.resolve(undefined),
    tab === 'job' && holds(reader, 'identity.approval-cover.manage')
      ? loadStandInNotes(employmentId, language, today())
      : Promise.resolve([]),
    tab === 'job' ? loadGrades() : Promise.resolve([]),
  ]);
  const rehire = tab === 'more' ? await loadRehireSource(employment, reader, login) : undefined;
  return { employment, record, choices, login, standIns, rehire, grades };
};

/** The tax and Social Security details and the bank account the Personal tab shows. */
export const loadPayrollFacts = async (
  employmentId: string | undefined,
  reader: SessionProfile | undefined,
): Promise<{ readonly payroll?: JordanProfile; readonly bank?: BankAccountView }> => {
  if (employmentId === undefined) return {};
  const [profile, bank] = await Promise.all([
    holds(reader, PROFILE_READ) ? loadStatutoryProfile(employmentId) : undefined,
    holds(reader, BANK_ACCOUNT_MANAGE) ? loadBankAccount(employmentId) : undefined,
  ]);
  return {
    ...(profile?.kind === 'ok' && profile.value !== undefined
      ? { payroll: profile.value.profile }
      : {}),
    ...(bank?.kind === 'ok' && bank.value !== undefined ? { bank: bank.value } : {}),
  };
};

/**
 * Each job's salary history (owner test 20 Dec 2026), only for a holder of the salary viewer
 * right; nothing is read for anybody else. A job is named by its position, never its number.
 */
export interface PayData {
  readonly plans: readonly CompensationPlanView[];
  readonly components: readonly CompensationComponentView[];
  readonly grades: readonly PayGradeView[];
  readonly histories: ReadonlyMap<string, SalaryHistory | undefined>;
  readonly jobs: readonly { readonly employmentId: string; readonly label: string }[];
}

export const loadPay = async (
  jobs: readonly ManagedJob[],
  label: (employmentId: string) => string,
  reader: SessionProfile | undefined,
  language: Language,
): Promise<PayData | undefined> => {
  if (!holds(reader, 'compensation.salary.read') || jobs.length === 0) return undefined;
  const [plans, components, grades, { faces }] = await Promise.all([
    apiRead<Paged<CompensationPlanView>>('/compensation/plans'),
    apiRead<Paged<CompensationComponentView>>('/compensation/components'),
    apiRead<Paged<PayGradeView>>('/compensation/grades'),
    namesAndFaces(language),
  ]);
  const items = components?.items ?? [];
  const histories = new Map<string, SalaryHistory | undefined>(
    await Promise.all(
      jobs.map(
        async ({ job }) =>
          [
            job.employmentId,
            await loadSalaryHistory(job.employmentId, items, faces, language),
          ] as const,
      ),
    ),
  );
  return {
    plans: plans?.items ?? [],
    components: items,
    grades: grades?.items ?? [],
    histories,
    jobs: jobs.map(({ job }) => ({
      employmentId: job.employmentId,
      label: label(job.employmentId),
    })),
  };
};

/** The person's roles page, when their job has a login. */
export const rolesHrefOf = (
  managed: readonly ManagedJob[] | undefined,
  employmentId: string | undefined,
  language: string,
): string | undefined => {
  const login = managed?.find((one) => one.job.employmentId === employmentId)?.login;
  return login?.hasLogin === true
    ? `/access/${encodeURIComponent(login.membershipId)}?lang=${language}`
    : undefined;
};
