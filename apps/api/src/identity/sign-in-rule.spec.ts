import 'reflect-metadata';

import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';

import { ADMIN, TOKEN, closeStaged, codeOf, stage } from './employee-logins.fixture.js';

/** Settings > Sign-in: the passkey password rule, through to Identity (ADR-0018, 14 Dec 2026). */

afterEach(closeStaged);

const answer = (passwordRule: string) => ({
  passkeysAvailable: true,
  passwordRule,
  stats: { people: 12, peopleWithPasskey: 5, adminsAndHr: 3, adminsAndHrWithPasskey: 2 },
});

describe('the sign-in rule', () => {
  it("reads and changes the organisation's rule at Identity, as the administrator", async () => {
    const staged = await stage(
      [
        (asked) =>
          asked.path === 'sign-in' && asked.method === 'GET'
            ? { status: 200, body: answer('everyone') }
            : undefined,
        (asked) =>
          asked.path === 'sign-in' && asked.method === 'PUT'
            ? {
                status: 200,
                body: answer((asked.body as { passwordRule: string }).passwordRule),
              }
            : undefined,
      ],
      ADMIN,
    );
    const read = await request(staged.server).get('/api/v1/identity/sign-in-rule').set(TOKEN);
    expect([read.status, read.body]).toEqual([200, answer('everyone')]);

    const changed = await request(staged.server)
      .put('/api/v1/identity/sign-in-rule')
      .set(TOKEN)
      .send({ passwordRule: 'admins-and-hr' });
    expect([changed.status, changed.body]).toEqual([200, answer('admins-and-hr')]);
    expect(staged.asked.at(-1)).toMatchObject({
      method: 'PUT',
      path: 'sign-in',
      body: { passwordRule: 'admins-and-hr' },
    });
  });

  it('refuses an unknown rule before asking Identity', async () => {
    const staged = await stage([], ADMIN);
    const changed = await request(staged.server)
      .put('/api/v1/identity/sign-in-rule')
      .set(TOKEN)
      .send({ passwordRule: 'nobody' });
    expect(changed.status).toBe(422);
    expect(staged.asked).toEqual([]);
  });

  it('is for the member administrator only', async () => {
    const staged = await stage([], { grants: ['identity.employee-login.manage'], mfa: true });
    const read = await request(staged.server).get('/api/v1/identity/sign-in-rule').set(TOKEN);
    expect(read.status).toBe(403);
    expect(staged.asked).toEqual([]);
  });

  it('tells the administrator to confirm it is them when Identity asks for it', async () => {
    const staged = await stage(
      [
        (asked) =>
          asked.path === 'sign-in' && asked.method === 'PUT'
            ? { status: 403, body: { code: 'REAUTHENTICATION_REQUIRED' } }
            : undefined,
      ],
      ADMIN,
    );
    const changed = await request(staged.server)
      .put('/api/v1/identity/sign-in-rule')
      .set(TOKEN)
      .send({ passwordRule: 'passkey-holders' });
    expect(changed.status).toBe(403);
    expect(codeOf(changed)[1]).toBe('work.sign_in_rule_reauthenticate');
  });
});
