import { afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

import { publicOrigin } from './middleware';

/**
 * Where a redirect points (security review L5). Behind the load balancer the request's `Host` and
 * protocol are not the service's own word, so a configured public origin wins over both.
 */

const request = (host: string): NextRequest =>
  new NextRequest('http://localhost:3002/', { headers: { host } });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the public origin', () => {
  it('is the configured origin whatever Host the request carries', () => {
    vi.stubEnv('WORK_PUBLIC_ORIGIN', 'https://work.example.com');

    expect(publicOrigin(request('attacker.example'))).toBe('https://work.example.com');
  });

  it('falls back to a well-formed Host when nothing is configured', () => {
    vi.stubEnv('WORK_PUBLIC_ORIGIN', '');

    expect(publicOrigin(request('work.localhost:3002'))).toBe('http://work.localhost:3002');
    expect(publicOrigin(request('bad host/path'))).toBe('http://localhost:3002');
  });
});
