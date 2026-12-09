'use server';

import { apiSend, type WriteOutcome } from '../shell/api-write';
import { backOf, flag, optionalText, text } from '../shell/form-data';
import { finish, refuse, type SetupCodeHandover } from '../shell/form-result';
import { addJob, startJob } from '../employment/job-writes';
import { addPerson } from '../people/person-writes';
import { exponentOf, isCurrencyCode, minorUnits } from '../payroll/currency';

import { hireStep } from './steps-address';

/**
 * "New employee" (owner decision, 3 Dec 2026): hiring in three steps, the way most companies do it.
 *
 *     1. person   the employee's own record           → step 2, carrying the person
 *     2. job      job, department, position, manager  → step 3, carrying the job
 *     3. finish   salary and login, both optional     → the summary
 *
 * Each step is the same API calls the separate screens make ("Add a person", "Give someone a job",
 * "Salary", "Employee login"), so the API's own checks and permissions apply unchanged. Each step
 * commits before the next is offered: if a later step is refused, what was saved stays saved and the
 * person continues from the step that was refused, never from the start.
 */

const languageOf = (form: FormData): 'en' | 'ar' => (text(form, 'lang') === 'ar' ? 'ar' : 'en');

/**
 * Step 1: the person. The national ID is required (owner test, 9 Dec 2026). On to the job once the
 * person and every detail are saved; when a detail was refused, back to step 1 showing what was
 * saved and what was not, so a refused detail is never silently lost on the way to step 2.
 */
export const hirePerson = async (form: FormData): Promise<void> => {
  if (optionalText(form, 'nationalId') === undefined) {
    return refuse(backOf(form), 'admin.hire.nationalIdRequired');
  }
  const { outcome, personId } = await addPerson(form);
  if (personId === undefined) return finish(outcome, backOf(form), 'admin.hire.saved.person');
  const step = outcome.kind === 'ok' ? 'job' : 'person';
  const next = hireStep(languageOf(form), step, { personId });
  return finish(outcome, next, 'admin.hire.saved.person', next);
};

/** Step 2: the job, its placement, contract and manager, and starting it when the person has. */
export const hireJob = async (form: FormData): Promise<void> => {
  const personId = text(form, 'personId');
  const { outcome, employmentId } = await addJob(form);
  if (employmentId === undefined) return finish(outcome, backOf(form), 'admin.hire.saved.job');
  const next = hireStep(languageOf(form), 'finish', { personId, employmentId });
  if (outcome.kind !== 'ok') return finish(outcome, next, 'admin.hire.saved.job');
  const started: WriteOutcome<unknown> = flag(form, 'startNow')
    ? await startJob(employmentId)
    : outcome;
  return finish(started, next, 'admin.hire.saved.job', next);
};

const recordSalary = async (
  form: FormData,
): Promise<WriteOutcome<unknown> | 'invalid' | undefined> => {
  const amount = optionalText(form, 'amount');
  const componentId = optionalText(form, 'componentId');
  if (amount === undefined || componentId === undefined) return undefined;
  const currencyCode = text(form, 'currencyCode');
  if (!isCurrencyCode(currencyCode)) return 'invalid';
  const amountMinor = minorUnits(amount.replace(/,/g, ''), currencyCode);
  if (amountMinor === undefined) return 'invalid';
  return apiSend('POST', '/compensation/recurring', {
    employmentId: text(form, 'employmentId'),
    componentId,
    amount: { amountMinor, currencyCode, currencyExponent: exponentOf(currencyCode) },
    effectiveFrom: text(form, 'salaryFrom'),
  });
};

interface LoginAdded {
  readonly membershipId?: string;
  readonly login?: string;
}

/**
 * The login, when asked for: by email, or by employment number with a setup code handed over on
 * the summary (ADR-0083; HR may give a code to an employee-only login, and every code emails the
 * company's administrators).
 */
/** The body of `POST /identity/employee-logins`: by email, or by number when there is none. */
const loginBody = (form: FormData, noEmail: boolean): Record<string, string> => {
  const email = optionalText(form, 'email');
  const displayName = optionalText(form, 'displayName');
  return {
    employmentId: text(form, 'employmentId'),
    ...(noEmail || email === undefined ? {} : { email }),
    locale: text(form, 'locale') === 'ar' ? 'ar' : 'en',
    ...(displayName === undefined ? {} : { displayName }),
  };
};

const recordLogin = async (
  form: FormData,
): Promise<{ readonly outcome?: WriteOutcome<unknown>; readonly handover?: SetupCodeHandover }> => {
  if (text(form, 'login') !== 'yes') return {};
  const noEmail = flag(form, 'noEmail');
  if (!noEmail && optionalText(form, 'email') === undefined) return {};
  const added = await apiSend<LoginAdded>(
    'POST',
    '/identity/employee-logins',
    loginBody(form, noEmail),
  );
  const membershipId = added.kind === 'ok' ? added.value?.membershipId : undefined;
  if (!noEmail || membershipId === undefined) return { outcome: added };
  return giveSetupCode(membershipId);
};

/** The one-time setup code for a login with no email, to hand over on the summary. */
const giveSetupCode = async (
  membershipId: string,
): Promise<{ readonly outcome: WriteOutcome<unknown>; readonly handover?: SetupCodeHandover }> => {
  const code = await apiSend<SetupCodeHandover>(
    'POST',
    `/identity/members/${encodeURIComponent(membershipId)}/setup-code`,
  );
  return code.kind === 'ok' && code.value !== undefined
    ? { outcome: code, handover: code.value }
    : { outcome: code };
};

/** Step 3: salary and login, each optional, then the summary. */
const missingAddress = (form: FormData): boolean =>
  text(form, 'login') === 'yes' &&
  !flag(form, 'noEmail') &&
  optionalText(form, 'email') === undefined;

export const hireFinish = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  if (missingAddress(form)) return refuse(back, 'admin.problem.emailOrNoEmail');
  const salary = await recordSalary(form);
  if (salary === 'invalid') return refuse(back, 'admin.paySetup.amountInvalid');
  if (salary !== undefined && salary.kind !== 'ok') {
    return finish(salary, back, 'admin.hire.saved.done');
  }
  const done = hireStep(languageOf(form), 'done', {
    personId: text(form, 'personId'),
    employmentId: text(form, 'employmentId'),
  });
  const login = await recordLogin(form);
  if (login.outcome !== undefined && login.outcome.kind !== 'ok') {
    // The salary is saved; the login is what to try again, from its own card on the job.
    return finish(login.outcome, salary === undefined ? back : done, 'admin.hire.saved.done');
  }
  return finish(
    { kind: 'ok', value: undefined },
    done,
    'admin.hire.saved.done',
    done,
    login.handover,
  );
};
