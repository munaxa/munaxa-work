import 'reflect-metadata';

import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { err, success } from '@work/kernel';
import type { IdentityDispatcher } from '@work/identity';
import { describe, expect, it } from 'vitest';

import { EmployeeLoginRehireService } from './employee-login-rehire.js';

/** Rehire (owner pick 10 Dec 2026): Work's checks before Identity moves the login. */

const OLD = '01930000-0000-7000-8000-0000000000a1';
const NEW = '01930000-0000-7000-8000-0000000000a2';

const jobs: Record<string, { personId: string; status: string }> = {
  [OLD]: { personId: 'person-reem', status: 'ended' },
  [NEW]: { personId: 'person-reem', status: 'active' },
};

const stage = (
  overrides: Record<string, { personId: string; status: string } | 'forbidden'> = {},
): { service: EmployeeLoginRehireService; sent: unknown[] } => {
  const sent: unknown[] = [];
  const all = { ...jobs, ...overrides };
  const dispatcher = {
    ask: (query: { employmentId: string }) => {
      const job = all[query.employmentId];
      if (job === 'forbidden')
        return Promise.resolve(
          err({ kind: 'forbidden', permission: 'employment.employment.read' }),
        );
      return Promise.resolve(
        job === undefined
          ? err({ kind: 'not_found', resource: 'employment' })
          : success({ employment: job }),
      );
    },
    send: (command: unknown) => {
      sent.push(command);
      return Promise.resolve(
        success({ membershipId: 'm-reem', linkId: 'l-new', membershipStatus: 'active' }),
      );
    },
  } as unknown as IdentityDispatcher;
  return { service: new EmployeeLoginRehireService(dispatcher), sent };
};

describe('moving a login to a rehired person’s new job', () => {
  it('asks Identity to move the link when both jobs are the same person’s and the old one ended', async () => {
    const { service, sent } = stage();

    await expect(service.move(NEW, OLD)).resolves.toMatchObject({ membershipId: 'm-reem' });
    expect(sent).toEqual([
      { commandName: 'identity.move-login-to-job', fromEmploymentId: OLD, toEmploymentId: NEW },
    ]);
  });

  it('refuses jobs of two different people, an old job still running, or a new job already ended', async () => {
    const cases: Record<string, { personId: string; status: string }>[] = [
      { [NEW]: { personId: 'person-omar', status: 'active' } },
      { [OLD]: { personId: 'person-reem', status: 'active' } },
      { [NEW]: { personId: 'person-reem', status: 'ended' } },
    ];
    for (const overrides of cases) {
      const { service, sent } = stage(overrides);
      await expect(service.move(NEW, OLD)).rejects.toBeInstanceOf(ConflictException);
      expect(sent).toEqual([]);
    }
  });

  it('is not found for an unknown job, and forbidden to a reader who cannot see jobs', async () => {
    await expect(
      stage().service.move('01930000-0000-7000-8000-0000000000ff', OLD),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(stage({ [OLD]: 'forbidden' }).service.move(NEW, OLD)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
