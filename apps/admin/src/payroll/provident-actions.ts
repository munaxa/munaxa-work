'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalNumber, optionalText, text } from '../shell/form-data';
import { finish, refuse } from '../shell/form-result';

import { basisPointsOfPercent } from './provident';

/**
 * Saving the company provident fund (ADR-0100): its terms, and who is in it. Every save is a new
 * version; the version read is sent back, so a save over somebody else's is refused.
 */

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const saveProvidentFund = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const employee = basisPointsOfPercent(text(form, 'employeePercent'));
  const employer = basisPointsOfPercent(text(form, 'employerPercent'));
  if (employee === undefined || employer === undefined) {
    return refuse(back, 'admin.providentFund.invalid.percent');
  }
  const base = text(form, 'base');
  if (base !== 'basic' && base !== 'fixed_pay') {
    return refuse(back, 'admin.providentFund.invalid.base');
  }
  const effectiveFrom = text(form, 'effectiveFrom');
  if (!DATE.test(effectiveFrom)) return refuse(back, 'admin.providentFund.invalid.date');
  const expectedVersion = optionalNumber(form, 'expectedVersion');
  return finish(
    await apiSend('PUT', '/payroll/provident-fund', {
      employeeBasisPoints: employee,
      employerBasisPoints: employer,
      base,
      effectiveFrom,
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
    }),
    back,
    'admin.result.providentFundSaved',
  );
};

/** The member's dates, or the message key that refuses them. */
const memberDates = (
  form: FormData,
): { readonly joinedOn: string; readonly leftOn?: string } | string => {
  const joinedOn = text(form, 'joinedOn');
  const leftOn = optionalText(form, 'leftOn');
  if (!DATE.test(joinedOn)) return 'admin.providentFund.invalid.date';
  if (leftOn === undefined) return { joinedOn };
  return DATE.test(leftOn) && leftOn >= joinedOn
    ? { joinedOn, leftOn }
    : 'admin.providentFund.invalid.date';
};

export const saveProvidentMember = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  // The add form's choice carries the job and, for somebody who left and rejoins, the membership
  // version last read: "<employmentId>|<version>".
  const [employmentId = '', chosenVersion = ''] = text(form, 'employmentId').split('|');
  if (!/^[0-9a-f-]{36}$/i.test(employmentId)) {
    return refuse(back, 'admin.providentFund.invalid.job');
  }
  const dates = memberDates(form);
  if (typeof dates === 'string') return refuse(back, dates);
  const expectedVersion =
    optionalNumber(form, 'expectedVersion') ??
    (/^\d+$/.test(chosenVersion) ? Number(chosenVersion) : undefined);
  return finish(
    await apiSend('PUT', `/payroll/employments/${employmentId}/provident-fund`, {
      ...dates,
      ...(expectedVersion === undefined ? {} : { expectedVersion }),
    }),
    back,
    'admin.result.providentMemberSaved',
  );
};
