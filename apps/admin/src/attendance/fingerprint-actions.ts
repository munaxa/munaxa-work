'use server';

import { apiSend } from '../shell/api-write';
import { backOf, optionalText, segment, text } from '../shell/form-data';
import { finish, finishWithConnectionKey } from '../shell/form-result';

/**
 * Attendance > Fingerprint devices (owner approved the connector design, 15 Dec 2026), as the
 * signed-in person. Every write is the API's, behind `attendance.policy.manage`; the API checks
 * each body, so nothing here decides what a valid key or number is.
 */

export const makeConnectionKey = async (form: FormData): Promise<void> => {
  const workSiteId = optionalText(form, 'workSiteId');
  const outcome = await apiSend<{ readonly key?: unknown }>(
    'POST',
    '/attendance/fingerprint/keys',
    {
      name: text(form, 'name'),
      ...(workSiteId === undefined ? {} : { workSiteId }),
    },
  );
  return finishWithConnectionKey(outcome, backOf(form));
};

export const revokeConnectionKey = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('DELETE', `/attendance/fingerprint/keys/${segment(form, 'keyId')}`);
  return finish(outcome, backOf(form), 'admin.result.connectionKeyRevoked');
};

export const setOwnDeviceNumbers = async (form: FormData): Promise<void> => {
  const outcome = await apiSend('PUT', '/attendance/fingerprint/settings', {
    ownNumbers: form.get('ownNumbers') === 'on',
  });
  return finish(outcome, backOf(form), 'admin.result.deviceNumbersSaved');
};

export const setDeviceNumber = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'PUT',
    `/attendance/fingerprint/numbers/${segment(form, 'employmentId')}`,
    { deviceNumber: text(form, 'deviceNumber') },
  );
  return finish(outcome, backOf(form), 'admin.result.deviceNumberSaved');
};

export const clearDeviceNumber = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'DELETE',
    `/attendance/fingerprint/numbers/${segment(form, 'employmentId')}`,
  );
  return finish(outcome, backOf(form), 'admin.result.deviceNumberCleared');
};

/** A number that is not an employee (a third party's staff): its punches are dropped. */
export const ignoreDeviceNumber = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'PUT',
    `/attendance/fingerprint/unmatched/${segment(form, 'unmatchedId')}/ignore`,
  );
  return finish(outcome, backOf(form), 'admin.result.deviceNumberIgnored');
};

export const stopIgnoringDeviceNumber = async (form: FormData): Promise<void> => {
  const outcome = await apiSend(
    'DELETE',
    `/attendance/fingerprint/unmatched/${segment(form, 'unmatchedId')}/ignore`,
  );
  return finish(outcome, backOf(form), 'admin.result.deviceNumberUnignored');
};
