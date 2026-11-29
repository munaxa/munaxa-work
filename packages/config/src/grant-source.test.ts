import { describe, expect, it } from 'vitest';

import { ConfigurationError, loadEnvironment } from './environment.js';

/** Where Work grants come from, and the second factor for sensitive ones (MW-012, H-5). */
const valid = { DATABASE_URL: 'postgresql://user:pass@localhost:5432/work' };
const production = {
  ...valid,
  NODE_ENV: 'production',
  PII_MATCH_SECRET: 'a'.repeat(48),
  LICENSING_MODE: 'CONTROL_PLANE',
  CONTROL_PLANE_URL: 'https://control.munaxa.test',
  CONTROL_PLANE_TOKEN: 'mxc_00000000-0000-4000-8000-000000000000_secret',
};

describe('the grant source (ADR-0081)', () => {
  it('refuses token grants unless the rollout fallback is asked for by name', () => {
    expect(loadEnvironment(valid).PLATFORM_AUTH_TOKEN_GRANTS).toBe('refuse');
    expect(
      loadEnvironment({ ...valid, PLATFORM_AUTH_TOKEN_GRANTS: 'accept' })
        .PLATFORM_AUTH_TOKEN_GRANTS,
    ).toBe('accept');
    expect(() => loadEnvironment({ ...valid, PLATFORM_AUTH_TOKEN_GRANTS: 'yes' })).toThrow(
      ConfigurationError,
    );
  });
});

describe('two-step verification for sensitive permissions (H-5)', () => {
  it('is required by default, in every environment', () => {
    expect(loadEnvironment(valid).WORK_SENSITIVE_PERMISSIONS_MFA).toBe('required');
    expect(loadEnvironment(production).WORK_SENSITIVE_PERMISSIONS_MFA).toBe('required');
  });

  it('may be turned off on a laptop and never in production', () => {
    expect(
      loadEnvironment({ ...valid, WORK_SENSITIVE_PERMISSIONS_MFA: 'off' })
        .WORK_SENSITIVE_PERMISSIONS_MFA,
    ).toBe('off');
    const act = (): unknown =>
      loadEnvironment({ ...production, WORK_SENSITIVE_PERMISSIONS_MFA: 'off' });
    expect(act).toThrow(/WORK_SENSITIVE_PERMISSIONS_MFA/);
  });
});
