import type { CreateEmployment, Employment } from '../domain/employment.js';

type AmendFields = Parameters<Employment['amend']>[0];

/** The optional facts a create may carry, hoisted so the handler stays inside its budget. */
export const optionalCreateFields = (
  command: Partial<CreateEmployment>,
): Partial<CreateEmployment> =>
  definedOnly({
    externalEmployeeNumber: command.externalEmployeeNumber,
    employmentCategoryCode: command.employmentCategoryCode,
    employmentClassCode: command.employmentClassCode,
    originalHireDate: command.originalHireDate,
    metadata: command.metadata,
  });

/** The fields that were given, without the ones left undefined. */
const definedOnly = <T extends object>(fields: T): Partial<T> =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Partial<T>;

/** The facts an amend changes, hoisted so the handler stays inside its budget. */
export const amendedFields = (command: AmendFields): AmendFields => {
  return {
    ...definedOnly({
      employmentTypeCode: command.employmentTypeCode,
      employmentCategoryCode: command.employmentCategoryCode,
      employmentClassCode: command.employmentClassCode,
      externalEmployeeNumber: command.externalEmployeeNumber,
      startDate: command.startDate,
    }),
    ...(command.clearEmploymentClass === true ? { clearEmploymentClass: true } : {}),
  };
};
