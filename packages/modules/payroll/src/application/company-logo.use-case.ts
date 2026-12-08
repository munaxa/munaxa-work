import { createHash } from 'node:crypto';

import {
  success,
  uuidV7,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
} from '@work/kernel';

import { checkedLogo } from '../domain/company-logo.js';
import type { CompanyLogoFile } from './company-logo-port.js';

export type { CompanyLogoFile, CompanyLogoStore } from './company-logo-port.js';
import { notFound, refusedBy } from './payroll-context.js';
import { PayrollPermissions } from './payroll-permissions.js';
import type { PayrollDependencies } from './payroll-dependencies.js';

/**
 * The company logo on payslips (owner, 8 Dec 2026). Whoever sets payroll up (`payroll.manage`)
 * uploads or removes it. It is printed on every payslip and is not personal data, so anyone who
 * works in payroll (`payroll.read`) or reads their own payslips (`payroll.read-own`) may read it.
 */

export interface UploadCompanyLogo extends Command {
  readonly commandName: 'payroll.upload-company-logo';
  readonly mediaType: string;
  readonly content: Uint8Array;
}

export interface RemoveCompanyLogo extends Command {
  readonly commandName: 'payroll.remove-company-logo';
}

export interface ReadCompanyLogo extends Query {
  readonly queryName: 'payroll.company-logo';
}

export interface ReadMyCompanyLogo extends Query {
  readonly queryName: 'payroll.my-company-logo';
}

/** Asked before an upload body is read, so only people who may change the logo use a slot. */
export interface MayChangeCompanyLogo extends Query {
  readonly queryName: 'payroll.may-change-company-logo';
}

export const mayChangeCompanyLogoHandler = (): QueryHandler<
  MayChangeCompanyLogo,
  { readonly allowed: true }
> => ({
  queryName: 'payroll.may-change-company-logo',
  permission: PayrollPermissions.manage,
  handle: () => Promise.resolve(success({ allowed: true as const })),
});

export const uploadCompanyLogoHandler = (
  dependencies: PayrollDependencies,
): CommandHandler<UploadCompanyLogo, { readonly uploaded: true }> => ({
  commandName: 'payroll.upload-company-logo',
  permission: PayrollPermissions.manage,

  handle: async (command) => {
    const logo = checkedLogo(command.mediaType, command.content);
    if (!logo.ok) return refusedBy(logo.error);

    return dependencies.unitOfWork.execute(async (transaction) => {
      await dependencies.stores.companyLogo.replace(transaction, {
        id: uuidV7(),
        sha256: createHash('sha256').update(logo.value.content).digest('hex'),
        ...logo.value,
      });
      return success({ uploaded: true as const });
    });
  },
});

export const removeCompanyLogoHandler = (
  dependencies: PayrollDependencies,
): CommandHandler<RemoveCompanyLogo, { readonly removed: true }> => ({
  commandName: 'payroll.remove-company-logo',
  permission: PayrollPermissions.manage,

  handle: async () =>
    dependencies.unitOfWork.execute(async (transaction) => {
      await dependencies.stores.companyLogo.remove(transaction);
      return success({ removed: true as const });
    }),
});

const readLogo = (dependencies: PayrollDependencies) => async () =>
  dependencies.unitOfWork.execute(async (transaction) => {
    const file = await dependencies.stores.companyLogo.read(transaction);
    return file === undefined ? notFound<CompanyLogoFile>('company-logo') : success(file);
  });

export const readCompanyLogoHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadCompanyLogo, CompanyLogoFile> => ({
  queryName: 'payroll.company-logo',
  permission: PayrollPermissions.read,
  handle: readLogo(dependencies),
});

export const readMyCompanyLogoHandler = (
  dependencies: PayrollDependencies,
): QueryHandler<ReadMyCompanyLogo, CompanyLogoFile> => ({
  queryName: 'payroll.my-company-logo',
  permission: PayrollPermissions.readOwn,
  handle: readLogo(dependencies),
});
