import type { RuleDefinition } from '@work/kernel';

import { accept, refuse, type PayrollResult } from './payroll-rejection.js';
import {
  isCode,
  isCurrencyCode,
  isExtraSalaries,
  isPayFrequency,
  isProrationBasis,
  isRoundingMode,
  MAX_CURRENCY_EXPONENT,
  type PayFrequency,
  type ProrationBasis,
  type RoundingMode,
} from './payroll-vocabulary.js';

/**
 * A payroll group: **the population a run covers, and the policy it is calculated under**.
 *
 * The legal entity is mandatory and is the anchor for everything jurisdictional. ADR-0035 puts the
 * country and the currency on the legal entity rather than on the tenant, so a group spanning two
 * entities would span two countries and have no single statutory answer — which is why it cannot.
 *
 * A tenant may have several groups: monthly staff and weekly labourers in one entity, and a
 * separate set per entity. Nothing here assumes one payroll per tenant and nothing hardcodes a
 * cadence.
 *
 * **Membership is a rule, not a list.** A stored membership is a fourth copy of the workforce that
 * goes stale the moment somebody transfers; a rule evaluated against facts Employment publishes
 * cannot. The rule and its version are written into every input snapshot, so re-running a closed
 * period selects the people the rule selected *then* — which is what makes a historical population
 * reproducible (D-18).
 */

export interface PayrollGroupState {
  readonly payrollGroupId: string;
  readonly legalEntityId: string;
  readonly code: string;
  readonly name: Readonly<Record<string, string>>;
  readonly payFrequency: PayFrequency;
  /** The currencies this group pays in. A group permitting exactly one is the common case. */
  readonly permittedCurrencies: readonly string[];
  readonly currencyExponents: Readonly<Record<string, number>>;
  readonly prorationBasis: ProrationBasis;
  readonly roundingMode: RoundingMode;
  /** Whether a suspended employment is paid. **No default** — it is a contract question (§54). */
  readonly paysSuspended: boolean;
  /** Membership, as data. Versioned, and snapshotted with every run. */
  readonly eligibilityRule?: RuleDefinition;
  readonly eligibilityRuleVersion: number;
  /** The country pack this group's statutory rules would come from. Nothing implements one. */
  readonly countryPackId?: string;
  readonly countryPackVersion?: number;
  /**
   * Opaque tenant-configured account codes, and the payment method a run's instructions name.
   *
   * **Payroll owns no chart of accounts** and no payment rail. These are strings a tenant supplies
   * so the accounting output and the payment instruction carry a reference a future Finance or
   * payment domain can resolve; nothing here interprets one (ADR-0067).
   */
  readonly expenseAccount: string;
  readonly deductionAccount: string;
  readonly payableAccount: string;
  /** Optional journal accounts; absent ones fall back as `journalAccountsOf` says. */
  readonly employerCostAccount?: string;
  readonly socialSecurityPayableAccount?: string;
  readonly taxPayableAccount?: string;
  readonly paymentMethodCode: string;
  /**
   * Which pay an overtime hour is priced from (owner, 8 Dec 2026): every fixed monthly item that is
   * pay for work, or the basic salary alone. Absent means `fixed_pay`. The country pack reads it.
   */
  readonly overtimeBase?: OvertimeBase;
  /**
   * Extra monthly salaries the company pays a year: 1 for a 13th salary, 2 for a 13th and 14th
   * (owner, 12 Dec 2026). Absent means none. The country pack adds them, spread over twelve
   * months, to a Social Security wage it works out from the basic salary (ADR-0100).
   */
  readonly extraSalariesPerYear?: number;
  /**
   * The day this group began paying overtime through payroll (review N-1): claims for work before
   * it were settled by hand and stay outside payroll. Set by the database, never by the app;
   * absent only where a store keeps no such day, and then no claim is held back.
   */
  readonly overtimePaidFrom?: string;
  readonly active: boolean;
  readonly version: number;
}

export const OVERTIME_BASES = ['fixed_pay', 'basic'] as const;
export type OvertimeBase = (typeof OVERTIME_BASES)[number];

export const isOvertimeBase = (value: unknown): value is OvertimeBase =>
  typeof value === 'string' && (OVERTIME_BASES as readonly string[]).includes(value);

export interface DefinePayrollGroup {
  readonly payrollGroupId: string;
  readonly legalEntityId: string;
  readonly code: string;
  readonly name: Readonly<Record<string, string>>;
  readonly payFrequency: string;
  readonly permittedCurrencies: readonly { readonly code: string; readonly exponent: number }[];
  readonly prorationBasis: string;
  readonly roundingMode: string;
  readonly paysSuspended: boolean;
  readonly eligibilityRule?: RuleDefinition;
  readonly countryPackId?: string;
  readonly countryPackVersion?: number;
  readonly expenseAccount: string;
  readonly deductionAccount: string;
  readonly payableAccount: string;
  readonly employerCostAccount?: string;
  readonly socialSecurityPayableAccount?: string;
  readonly taxPayableAccount?: string;
  readonly paymentMethodCode: string;
}

export const definePayrollGroup = (
  command: DefinePayrollGroup,
): PayrollResult<PayrollGroupState> => {
  if (!isCode(command.code)) return refuse('code_malformed', { code: command.code });
  if (!isPayFrequency(command.payFrequency)) {
    return refuse('pay_frequency_unknown', { payFrequency: command.payFrequency });
  }
  if (!isProrationBasis(command.prorationBasis)) {
    return refuse('proration_basis_unknown', { prorationBasis: command.prorationBasis });
  }
  if (!isRoundingMode(command.roundingMode)) {
    return refuse('rounding_mode_unknown', { rounding: command.roundingMode });
  }
  const accounts = checkedAccounts(command);
  if (!accounts.ok) return accounts;

  const currencies = checkedCurrencies(command.permittedCurrencies);

  if (!currencies.ok) return currencies;

  return accept({
    payrollGroupId: command.payrollGroupId,
    legalEntityId: command.legalEntityId,
    code: command.code,
    name: command.name,
    payFrequency: command.payFrequency,
    permittedCurrencies: currencies.value.codes,
    currencyExponents: currencies.value.exponents,
    prorationBasis: command.prorationBasis,
    roundingMode: command.roundingMode,
    paysSuspended: command.paysSuspended,
    ...(command.eligibilityRule === undefined ? {} : { eligibilityRule: command.eligibilityRule }),
    eligibilityRuleVersion: 1,
    ...(command.countryPackId === undefined ? {} : { countryPackId: command.countryPackId }),
    ...(command.countryPackVersion === undefined
      ? {}
      : { countryPackVersion: command.countryPackVersion }),
    expenseAccount: command.expenseAccount,
    deductionAccount: command.deductionAccount,
    payableAccount: command.payableAccount,
    ...optionalAccounts(command),
    paymentMethodCode: command.paymentMethodCode,
    active: true,
    version: 1,
  });
};

interface CheckedCurrencies {
  readonly codes: readonly string[];
  readonly exponents: Readonly<Record<string, number>>;
}

/**
 * The currencies a group pays in, each with its exponent stated.
 *
 * The exponent is required rather than looked up, for the reason ADR-0061 gives: nothing in this
 * repository publishes one, and a group assuming two decimal places would be wrong by a factor of
 * ten in Jordan, Kuwait, Bahrain and Oman.
 */
const checkedCurrencies = (
  input: readonly { readonly code: string; readonly exponent: number }[],
): PayrollResult<CheckedCurrencies> => {
  if (input.length === 0) return refuse('permitted_currencies_empty');

  const exponents: Record<string, number> = {};

  for (const currency of input) {
    if (!isCurrencyCode(currency.code)) {
      return refuse('currency_code_malformed', { currencyCode: currency.code });
    }
    if (
      !Number.isInteger(currency.exponent) ||
      currency.exponent < 0 ||
      currency.exponent > MAX_CURRENCY_EXPONENT
    ) {
      return refuse('currency_exponent_implausible', { currencyCode: currency.code });
    }
    if (exponents[currency.code] !== undefined) {
      return refuse('currency_duplicated', { currencyCode: currency.code });
    }
    exponents[currency.code] = currency.exponent;
  }

  return accept({ codes: input.map((currency) => currency.code), exponents });
};

/** Whether a group pays in a currency at all. A block in any other is a recorded exception. */
export const permitsCurrency = (group: PayrollGroupState, currencyCode: string): boolean =>
  group.permittedCurrencies.includes(currencyCode);

/**
 * Amending a group **advances the eligibility rule's version** whenever the rule itself changes.
 *
 * The version is what a historical snapshot names, so it must move when the rule moves and must not
 * move when only a display name does — otherwise every cosmetic edit would make old runs look as
 * though they were selected under different rules.
 */
export interface AmendPayrollGroup {
  readonly name?: Readonly<Record<string, string>>;
  readonly prorationBasis?: string;
  readonly roundingMode?: string;
  readonly paysSuspended?: boolean;
  readonly eligibilityRule?: RuleDefinition;
  readonly active?: boolean;
  readonly expenseAccount?: string;
  readonly deductionAccount?: string;
  readonly payableAccount?: string;
  /** An empty string clears an optional account, so the group falls back again. */
  readonly employerCostAccount?: string;
  readonly socialSecurityPayableAccount?: string;
  readonly taxPayableAccount?: string;
  readonly paymentMethodCode?: string;
  readonly overtimeBase?: string;
  readonly extraSalariesPerYear?: number;
  readonly expectedVersion: number;
}

const checkedPaySettings = (command: AmendPayrollGroup): PayrollResult<true> => {
  if (command.overtimeBase !== undefined && !isOvertimeBase(command.overtimeBase)) {
    return refuse('overtime_base_unknown', { overtimeBase: command.overtimeBase });
  }
  const extra = command.extraSalariesPerYear;
  return extra === undefined || isExtraSalaries(extra)
    ? accept(true)
    : refuse('extra_salaries_invalid');
};

export const amendPayrollGroup = (
  state: PayrollGroupState,
  command: AmendPayrollGroup,
): PayrollResult<PayrollGroupState> => {
  if (state.version !== command.expectedVersion) return refuse('concurrent_modification');
  if (command.prorationBasis !== undefined && !isProrationBasis(command.prorationBasis)) {
    return refuse('proration_basis_unknown', { prorationBasis: command.prorationBasis });
  }
  if (command.roundingMode !== undefined && !isRoundingMode(command.roundingMode)) {
    return refuse('rounding_mode_unknown', { rounding: command.roundingMode });
  }
  const accounts = checkedAccounts(command);
  if (!accounts.ok) return accounts;
  const settings = checkedPaySettings(command);
  if (!settings.ok) return settings;

  return accept({
    ...withoutClearedAccounts(state, command),
    ...supplied(command),
    ...suppliedAccounts(command),
    eligibilityRuleVersion: state.eligibilityRuleVersion + (ruleChanged(state, command) ? 1 : 0),
    version: state.version + 1,
  });
};

/** The fields the command actually supplied. An absent key leaves the state's own value alone. */
const supplied = (command: AmendPayrollGroup): Partial<PayrollGroupState> => ({
  ...(command.name === undefined ? {} : { name: command.name }),
  ...(command.prorationBasis === undefined
    ? {}
    : { prorationBasis: command.prorationBasis as PayrollGroupState['prorationBasis'] }),
  ...(command.roundingMode === undefined
    ? {}
    : { roundingMode: command.roundingMode as PayrollGroupState['roundingMode'] }),
  ...(command.paysSuspended === undefined ? {} : { paysSuspended: command.paysSuspended }),
  ...(command.eligibilityRule === undefined ? {} : { eligibilityRule: command.eligibilityRule }),
  ...(command.active === undefined ? {} : { active: command.active }),
  ...(isOvertimeBase(command.overtimeBase) ? { overtimeBase: command.overtimeBase } : {}),
  ...(isExtraSalaries(command.extraSalariesPerYear)
    ? { extraSalariesPerYear: command.extraSalariesPerYear }
    : {}),
});

/**
 * Whether the rule itself moved, as opposed to a display name beside it.
 *
 * Compared by serialization rather than by reference because a rule arrives as data from an edge
 * and is never the same object twice. The comparison is what keeps the version honest: it must move
 * when the rule moves, and must not move when only a label does, or every cosmetic edit would make
 * old runs look as though they were selected under different rules.
 */
const ruleChanged = (state: PayrollGroupState, command: AmendPayrollGroup): boolean =>
  command.eligibilityRule !== undefined &&
  JSON.stringify(command.eligibilityRule) !== JSON.stringify(state.eligibilityRule);

/** The account fields a group carries, required ones included. */
interface AccountFields {
  readonly expenseAccount?: string;
  readonly deductionAccount?: string;
  readonly payableAccount?: string;
  readonly employerCostAccount?: string;
  readonly socialSecurityPayableAccount?: string;
  readonly taxPayableAccount?: string;
  readonly paymentMethodCode?: string;
}

const REQUIRED_ACCOUNTS = [
  'expenseAccount',
  'deductionAccount',
  'payableAccount',
  'paymentMethodCode',
] as const;
const OPTIONAL_ACCOUNTS = [
  'employerCostAccount',
  'socialSecurityPayableAccount',
  'taxPayableAccount',
] as const;

/**
 * An account code an accounting system can take as it is: 1 to 64 characters, none of them a
 * control or invisible formatting character (Unicode Cc and Cf: C0/C1 controls, bidi overrides,
 * zero-width marks), so a code cannot look like a different account in a right-to-left file; and
 * not starting with `=`, `+`, `-` or `@`, so it cannot turn into a formula once a journal is saved
 * as CSV and reopened in a spreadsheet (security review L-1, 8 Dec 2026).
 */
const ACCOUNT_CODE = /^[^\p{Cc}\p{Cf}]{1,64}$/u;
const FORMULA_START = /^[=+\-@]/u;

export const isAccountCode = (value: string): boolean =>
  ACCOUNT_CODE.test(value) && [...value].length <= 64 && !FORMULA_START.test(value);

const checkedAccounts = (fields: AccountFields): PayrollResult<true> => {
  for (const key of REQUIRED_ACCOUNTS) {
    const value = fields[key];
    if (value !== undefined && !isAccountCode(value.trim())) {
      return refuse('account_code_malformed', { field: key });
    }
  }
  for (const key of OPTIONAL_ACCOUNTS) {
    const value = fields[key];
    if (value !== undefined && value.trim() !== '' && !isAccountCode(value.trim())) {
      return refuse('account_code_malformed', { field: key });
    }
  }
  return accept(true);
};

const optionalAccounts = (fields: AccountFields): Partial<PayrollGroupState> =>
  Object.fromEntries(
    OPTIONAL_ACCOUNTS.flatMap((key) => {
      const value = fields[key]?.trim();
      return value === undefined || value === '' ? [] : [[key, value]];
    }),
  );

const suppliedAccounts = (fields: AccountFields): Partial<PayrollGroupState> => ({
  ...Object.fromEntries(
    REQUIRED_ACCOUNTS.flatMap((key) => {
      const value = fields[key]?.trim();
      return value === undefined ? [] : [[key, value]];
    }),
  ),
  ...optionalAccounts(fields),
});

/** Drops an optional account the command clears with an empty string. */
const withoutClearedAccounts = (
  state: PayrollGroupState,
  fields: AccountFields,
): PayrollGroupState => {
  const cleared = OPTIONAL_ACCOUNTS.filter((key) => fields[key]?.trim() === '');
  if (cleared.length === 0) return state;
  const copy: Record<string, unknown> = { ...state };
  for (const key of cleared) delete copy[key];
  return copy as unknown as PayrollGroupState;
};

/** The accounts a run books to, with the fallbacks a group that names fewer accounts gets. */
export interface JournalAccounts {
  readonly expense: string;
  readonly employerCost: string;
  readonly socialSecurityPayable: string;
  readonly taxPayable: string;
  readonly otherDeductions: string;
  readonly netPayable: string;
}

export const journalAccountsOf = (group: PayrollGroupState): JournalAccounts => ({
  expense: group.expenseAccount,
  employerCost: group.employerCostAccount ?? group.expenseAccount,
  socialSecurityPayable: group.socialSecurityPayableAccount ?? group.deductionAccount,
  taxPayable: group.taxPayableAccount ?? group.deductionAccount,
  otherDeductions: group.deductionAccount,
  netPayable: group.payableAccount,
});
