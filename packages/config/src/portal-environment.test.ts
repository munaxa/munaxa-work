import { describe, expect, it } from 'vitest';

import { ConfigurationError } from './environment.js';
import { loadPortalEnvironment } from './portal-environment.js';

/** The portal's public origin (security review L5): a bare origin or nothing, never a guess. */
describe('WORK_PUBLIC_ORIGIN', () => {
  it('is absent when unset or blank', () => {
    expect(loadPortalEnvironment({}).WORK_PUBLIC_ORIGIN).toBeUndefined();
    expect(loadPortalEnvironment({ WORK_PUBLIC_ORIGIN: ' ' }).WORK_PUBLIC_ORIGIN).toBeUndefined();
  });

  it('normalizes a bare origin', () => {
    expect(
      loadPortalEnvironment({ WORK_PUBLIC_ORIGIN: ' https://Work.Example.com/ ' })
        .WORK_PUBLIC_ORIGIN,
    ).toBe('https://work.example.com');
  });

  it.each([
    'ftp://work.example.com',
    'https://user:pw@work.example.com',
    'https://work.example.com/me',
    'https://work.example.com/?x=1',
    'https://work.example.com#top',
    'not a url',
  ])('refuses to start with %s', (value) => {
    expect(() => loadPortalEnvironment({ WORK_PUBLIC_ORIGIN: value })).toThrow(ConfigurationError);
  });
});
