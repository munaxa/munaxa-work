import { z } from 'zod';

/**
 * Munaxa Control's "New customer" for Work in the cloud (17 Dec 2026): its settings and the check
 * that they are all there, kept beside `environment.ts` so that file stays within its budget.
 */
export const cloudSetupFields = {
  /**
   * Munaxa Control's "New customer" for Work in the cloud (17 Dec 2026): `enabled` makes this
   * deployment collect new companies from Control, ask Identity for each one's organisation and
   * first administrator, and make the Work company bound to it (`apps/api/src/cloud-setup`). Needs
   * `LICENSING_MODE=CONTROL_PLANE`, `PLATFORM_AUTH_ISSUER` and Work's Identity client below.
   */
  WORK_CLOUD_SETUP: z.enum(['enabled', 'disabled']).default('disabled'),
  /**
   * Work's own Identity client for it: a `work-` client serving organisation `*`, listed in
   * Identity's `IDENTITY_OIDC_ORGANISATION_CLIENTS`. The secret is a secret: from the deployment's
   * secret store, never a file in the repository.
   */
  WORK_CLOUD_SETUP_CLIENT_ID: z
    .string()
    .regex(/^work-[a-z0-9-]{1,60}$/, 'a work- client id')
    .optional(),
  WORK_CLOUD_SETUP_CLIENT_SECRET: z.string().min(32).optional(),
};

/** The settings this reads; `Environment` satisfies it structurally, so no import cycle. */
export interface CloudSetupSettings {
  readonly WORK_CLOUD_SETUP: 'enabled' | 'disabled';
  readonly WORK_CLOUD_SETUP_CLIENT_ID?: string | undefined;
  readonly WORK_CLOUD_SETUP_CLIENT_SECRET?: string | undefined;
  readonly LICENSING_MODE: string;
  readonly PLATFORM_AUTH_ISSUER?: string | undefined;
}

/** Cloud setup is either fully configured or off; never half of it. */
export const cloudSetupIssues = (environment: CloudSetupSettings): readonly string[] => {
  if (environment.WORK_CLOUD_SETUP !== 'enabled') return [];
  const issues: string[] = [];
  if (environment.LICENSING_MODE !== 'CONTROL_PLANE') {
    issues.push('WORK_CLOUD_SETUP: enabled needs LICENSING_MODE=CONTROL_PLANE.');
  }
  if (!environment.PLATFORM_AUTH_ISSUER) {
    issues.push('WORK_CLOUD_SETUP: enabled needs PLATFORM_AUTH_ISSUER (Identity).');
  }
  if (!environment.WORK_CLOUD_SETUP_CLIENT_ID || !environment.WORK_CLOUD_SETUP_CLIENT_SECRET) {
    issues.push(
      'WORK_CLOUD_SETUP: enabled needs WORK_CLOUD_SETUP_CLIENT_ID and WORK_CLOUD_SETUP_CLIENT_SECRET.',
    );
  }
  return issues;
};
