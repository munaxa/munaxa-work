import { describe, expect, it } from 'vitest';

import { freshNonce, pageContentSecurityPolicy } from './content-security';

type StaticPolicy = (options: { production: boolean }) => string;

/** The configured policy, loaded by path so the type checker does not resolve the .mjs file. */
const configured = async (): Promise<StaticPolicy> => {
  const path = '../../security-headers.mjs';
  const module = (await import(/* @vite-ignore */ path)) as {
    contentSecurityPolicy: StaticPolicy;
  };
  return module.contentSecurityPolicy;
};

const withoutScripts = (policy: string): string[] =>
  policy.split('; ').filter((directive) => !directive.startsWith('script-src '));

describe('the page Content-Security-Policy', () => {
  it.each([true, false])(
    'matches security-headers.mjs apart from scripts (production %s)',
    async (production) => {
      const policy = pageContentSecurityPolicy({ production, nonce: 'n0nce' });
      expect(withoutScripts(policy)).toEqual(withoutScripts((await configured())({ production })));
    },
  );

  it('runs only scripts that carry the nonce, never inline ones or eval in production', () => {
    const policy = pageContentSecurityPolicy({ production: true, nonce: 'n0nce' });
    const scripts = policy.split('; ').find((directive) => directive.startsWith('script-src '));
    expect(scripts).toBe("script-src 'self' 'nonce-n0nce' 'strict-dynamic'");
  });

  it('mints a different 128-bit nonce each time', () => {
    const first = freshNonce();
    expect(first).toMatch(/^[A-Za-z0-9+/]{22}==$/);
    expect(freshNonce()).not.toBe(first);
  });
});
