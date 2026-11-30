import { describe, expect, it } from 'vitest';

import { ConfigurationError, loadEnvironment } from './environment.js';

const base = { DATABASE_URL: 'postgresql://work@localhost:5432/work' };
const production = {
  ...base,
  NODE_ENV: 'production',
  PII_MATCH_SECRET: 'a'.repeat(48),
  LICENSING_MODE: 'CONTROL_PLANE',
  CONTROL_PLANE_URL: 'https://control.munaxa.test',
  CONTROL_PLANE_TOKEN: 'mxc_00000000-0000-4000-8000-000000000000_secret',
};

describe('M-5 hardening configuration', () => {
  it('turns rate limiting on by default, with documented limits', () => {
    const environment = loadEnvironment(base);

    expect(environment.RATE_LIMIT_ENABLED).toBe(true);
    expect(environment.RATE_LIMIT_USER_PER_MINUTE).toBe(1_000);
    expect(environment.RATE_LIMIT_ANONYMOUS_IP_PER_MINUTE).toBe(300);
    expect(environment.TRUST_PROXY_HOPS).toBe(0);
  });

  it('lets a developer machine switch rate limiting off', () => {
    expect(loadEnvironment({ ...base, RATE_LIMIT_ENABLED: 'false' }).RATE_LIMIT_ENABLED).toBe(
      false,
    );
  });

  it('refuses rate limiting off in production', () => {
    expect(() => loadEnvironment({ ...production, RATE_LIMIT_ENABLED: 'false' })).toThrow(
      /RATE_LIMIT_ENABLED/,
    );
  });

  it('reads the proxy hop count behind a load balancer', () => {
    expect(loadEnvironment({ ...base, TRUST_PROXY_HOPS: '1' }).TRUST_PROXY_HOPS).toBe(1);
  });
});

describe('H-6 notification configuration', () => {
  it('delivers nothing by default, as before', () => {
    expect(loadEnvironment(base).NOTIFICATIONS_EMAIL_TRANSPORT).toBe('none');
  });

  it('needs a sender for SES', () => {
    const act = (): unknown => loadEnvironment({ ...base, NOTIFICATIONS_EMAIL_TRANSPORT: 'ses' });

    expect(act).toThrow(ConfigurationError);
    expect(act).toThrow(/NOTIFICATIONS_EMAIL_FROM/);
  });

  it('accepts SES with a sender in production', () => {
    const environment = loadEnvironment({
      ...production,
      NOTIFICATIONS_EMAIL_TRANSPORT: 'ses',
      NOTIFICATIONS_EMAIL_FROM: 'Munaxa Work <no-reply@munaxa.com>',
      WORK_PUBLIC_URL: 'https://work.munaxa.com',
    });

    expect(environment.NOTIFICATIONS_EMAIL_TRANSPORT).toBe('ses');
  });

  it('refuses the logging transport in production', () => {
    expect(() => loadEnvironment({ ...production, NOTIFICATIONS_EMAIL_TRANSPORT: 'log' })).toThrow(
      /NOTIFICATIONS_EMAIL_TRANSPORT/,
    );
  });

  it('refuses a plain-http link target in production', () => {
    expect(() =>
      loadEnvironment({ ...production, WORK_PUBLIC_URL: 'http://work.munaxa.com' }),
    ).toThrow(/WORK_PUBLIC_URL/);
  });
});

describe('H-6 document storage configuration', () => {
  it('has no storage by default, as before', () => {
    expect(loadEnvironment(base).DOCUMENTS_STORAGE).toBe('none');
  });

  it('needs a bucket for S3', () => {
    expect(() => loadEnvironment({ ...base, DOCUMENTS_STORAGE: 's3' })).toThrow(
      /DOCUMENTS_S3_BUCKET/,
    );
  });

  it('refuses something that is not a bucket name', () => {
    expect(() =>
      loadEnvironment({ ...base, DOCUMENTS_STORAGE: 's3', DOCUMENTS_S3_BUCKET: 's3://x/y' }),
    ).toThrow(ConfigurationError);
  });

  it('reads a complete S3 configuration with a 25 MiB default upload ceiling', () => {
    const environment = loadEnvironment({
      ...base,
      DOCUMENTS_STORAGE: 's3',
      DOCUMENTS_S3_BUCKET: 'munaxa-nonprod-work-documents',
    });

    expect(environment.DOCUMENTS_S3_BUCKET).toBe('munaxa-nonprod-work-documents');
    expect(environment.DOCUMENTS_MAX_UPLOAD_BYTES).toBe(25 * 1_024 * 1_024);
  });
});
