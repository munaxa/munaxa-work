import {
  success,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type ValidationFailure,
} from '@work/kernel';

import {
  isCountryCode,
  type StatutoryProfileCheck,
  type StatutoryProfileRecord,
} from '../domain/statutory-profile.js';
import type { StatutoryProfileView } from '../contracts/views.js';
import { conflicted, currentActor, notFound } from './payroll-context.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

/**
 * Recording and reading an employee's statutory profile (see `domain/statutory-profile.ts`).
 *
 * Writing is `payroll.manage`: the profile changes what an employee is withheld, so it is held by
 * whoever configures payroll, not by whoever reads it. Reading is `payroll.read-result`, because
 * the document says things about a named person (dependants, a disability, the reported wage) that
 * are as personal as what they are paid.
 *
 * The document is checked by the **country's own validator**, which the composition supplies from
 * the country pack. A country without one is refused: storing a document nobody can read would
 * look like a recorded profile that the calculation then silently ignores.
 */

export interface RecordStatutoryProfileCommand extends Command {
  readonly commandName: 'payroll.record-statutory-profile';
  readonly employmentId: string;
  readonly countryCode: string;
  readonly profile: unknown;
  /** The version the caller last read; absent when recording the first one. */
  readonly expectedVersion?: number;
}

export interface StatutoryProfileRecorded {
  readonly profileVersion: number;
}

export const recordStatutoryProfileHandler = (
  dependencies: PayrollDependencies,
): CommandHandler<RecordStatutoryProfileCommand, StatutoryProfileRecorded> => ({
  commandName: 'payroll.record-statutory-profile',
  permission: PayrollPermissions.manage,

  // A malformed document is a 400 naming the fields, before any transaction opens.
  validate: (command) => failuresOf(check(dependencies, command)),

  handle: (command) => {
    const checked = check(dependencies, command);

    if (!checked.ok) {
      return Promise.resolve(conflicted<StatutoryProfileRecorded>('statutory_profile_invalid'));
    }

    return dependencies.unitOfWork.execute(async (transaction) => {
      const { statutoryProfiles } = dependencies.stores;
      const current = await statutoryProfiles.current(
        transaction,
        command.employmentId,
        command.countryCode,
      );

      if ((current?.profileVersion ?? 0) !== (command.expectedVersion ?? 0)) {
        return conflicted<StatutoryProfileRecorded>('concurrent_modification');
      }
      const record: StatutoryProfileRecord = {
        employmentId: command.employmentId,
        countryCode: command.countryCode,
        profileVersion: (current?.profileVersion ?? 0) + 1,
        profile: checked.profile,
        recordedAt: dependencies.clock.now(),
        recordedBy: currentActor(),
      };

      // The unique index is the backstop for two writers who both read the same version.
      if (!(await statutoryProfiles.append(transaction, record))) {
        return conflicted<StatutoryProfileRecorded>('concurrent_modification');
      }
      return success({ profileVersion: record.profileVersion });
    });
  },
});

/** The country's validator on the submitted document; an unsupported country fails `countryCode`. */
const check = (
  dependencies: PayrollDependencies,
  command: RecordStatutoryProfileCommand,
): StatutoryProfileCheck => {
  const validate = isCountryCode(command.countryCode)
    ? dependencies.statutoryProfiles?.[command.countryCode]
    : undefined;

  return validate === undefined
    ? { ok: false, fields: ['countryCode'] }
    : validate(command.profile);
};

const failuresOf = (checked: StatutoryProfileCheck): readonly ValidationFailure[] =>
  checked.ok
    ? []
    : checked.fields.map((field) => ({
        field,
        message:
          field === 'countryCode'
            ? 'No statutory profile is supported for this country.'
            : 'Missing or not allowed for this country.',
      }));

export interface ReadStatutoryProfile extends Query {
  readonly queryName: 'payroll.statutory-profile';
  readonly employmentId: string;
  readonly countryCode: string;
}

export const readStatutoryProfileHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadStatutoryProfile, StatutoryProfileView> => ({
  queryName: 'payroll.statutory-profile',
  permission: PayrollPermissions.readResult,

  handle: async (query) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const record = isCountryCode(query.countryCode)
        ? await dependencies.stores.statutoryProfiles.current(
            transaction,
            query.employmentId,
            query.countryCode,
          )
        : undefined;

      // Not found means "nothing recorded": the pack's default applies to this employee.
      if (record === undefined) return notFound<StatutoryProfileView>('statutory_profile');

      return success({
        employmentId: record.employmentId,
        countryCode: record.countryCode,
        profileVersion: record.profileVersion,
        profile: record.profile,
        recordedAt: record.recordedAt.toISOString(),
        recordedBy: record.recordedBy,
      });
    }),
});
