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

describe('the rollout fallback in production (review M-6, L-3)', () => {
  const accepting = { ...production, PLATFORM_AUTH_TOKEN_GRANTS: 'accept' };

  it('needs a last day', () => {
    expect(() => loadEnvironment(accepting)).toThrow(/PLATFORM_AUTH_TOKEN_GRANTS_UNTIL: required/);
  });

  it('runs until that day and is refused after it', () => {
    expect(
      loadEnvironment({ ...accepting, PLATFORM_AUTH_TOKEN_GRANTS_UNTIL: '2999-12-31' })
        .PLATFORM_AUTH_TOKEN_GRANTS,
    ).toBe('accept');
    expect(() =>
      loadEnvironment({ ...accepting, PLATFORM_AUTH_TOKEN_GRANTS_UNTIL: '2020-01-01' }),
    ).toThrow(/"accept" ended on 2020-01-01/);
  });

  it('takes only a date, and asks nothing of a deployment that refuses token grants', () => {
    expect(() =>
      loadEnvironment({ ...accepting, PLATFORM_AUTH_TOKEN_GRANTS_UNTIL: 'next month' }),
    ).toThrow(ConfigurationError);
    expect(loadEnvironment(production).PLATFORM_AUTH_TOKEN_GRANTS).toBe('refuse');
  });
});

describe("Work's product credential for Identity (review M-4)", () => {
  it('is optional, and is never a short string', () => {
    expect(loadEnvironment(valid).IDENTITY_PRODUCT_CREDENTIAL).toBeUndefined();
    expect(
      loadEnvironment({ ...valid, IDENTITY_PRODUCT_CREDENTIAL: 'c'.repeat(32) })
        .IDENTITY_PRODUCT_CREDENTIAL,
    ).toBe('c'.repeat(32));
    expect(() => loadEnvironment({ ...valid, IDENTITY_PRODUCT_CREDENTIAL: 'short' })).toThrow(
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
