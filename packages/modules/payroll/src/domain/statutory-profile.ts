/**
 * An employee's statutory profile: the facts a country's tax and social-security law turns on that
 * no contract, compensation plan or attendance record says — residency, a filed family-status
 * certificate, the social-security category, the wage reported to the authority.
 *
 * Payroll **stores** the profile and **does not interpret it**. The shape belongs to the country
 * pack that reads it (Jordan's is `JordanEmployeeProfile` in `@work/country-packs`), the composition
 * supplies a validator for each supported country, and the calculation hands the stored document to
 * the pack through the snapshot. Nothing in this module knows what a dependants exemption is, which
 * is ADR-0067's line held one step further.
 *
 * Every change is a **new version**, never an edit: the table is append-only, and a payroll run
 * snapshots the version it calculated from. A payslip finalized in March is explained by March's
 * profile even after HR records a new certificate in April.
 */

/** A profile as a payroll run consumed it. `profile` is the pack's document, JSON-safe. */
export interface StatutoryProfileFacts {
  readonly countryCode: string;
  readonly profileVersion: number;
  readonly profile: Readonly<Record<string, unknown>>;
}

/** A stored version, with who recorded it and when. */
export interface StatutoryProfileRecord extends StatutoryProfileFacts {
  readonly employmentId: string;
  readonly recordedAt: Date;
  readonly recordedBy: string;
}

/** ISO 3166-1 alpha-2, upper case: the same code a legal entity carries. */
export const isCountryCode = (value: string): boolean => /^[A-Z]{2}$/.test(value);

/**
 * What a country's validator says about a submitted document.
 *
 * `fields` names what is wrong (a path such as `ssc.category`), never echoes a value: a profile
 * carries a disability count and documented medical costs, and a refusal's detail ends up in logs.
 */
export type StatutoryProfileCheck =
  | { readonly ok: true; readonly profile: Readonly<Record<string, unknown>> }
  | { readonly ok: false; readonly fields: readonly string[] };

/** One validator per supported country, keyed by country code. Absent means not supported. */
export type StatutoryProfileValidators = Readonly<
  Record<string, (document: unknown) => StatutoryProfileCheck>
>;
