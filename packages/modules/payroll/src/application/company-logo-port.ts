import type { Transaction } from '@work/kernel';

import type { LogoMediaType } from '../domain/company-logo.js';

/** Where the company logo on payslips is kept (8 Dec 2026), as a port the stores implement. */

export interface CompanyLogoFile {
  readonly mediaType: LogoMediaType;
  readonly content: Uint8Array;
}

export interface CompanyLogoStore {
  /** Replaces the tenant's logo in one statement: two racing uploads leave one logo. */
  replace(
    transaction: Transaction,
    logo: { readonly id: string; readonly sha256: string } & CompanyLogoFile,
  ): Promise<void>;
  /** Deletes the row, not only marks it. */
  remove(transaction: Transaction): Promise<void>;
  read(transaction: Transaction): Promise<CompanyLogoFile | undefined>;
  exists(transaction: Transaction): Promise<boolean>;
}
