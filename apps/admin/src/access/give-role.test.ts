import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Giving a role to several people at once from the Roles panel (owner, 20 Dec 2026). */

const sent: string[] = [];

vi.mock('../shell/api-write', () => ({
  apiSend: (method: string, path: string) => {
    sent.push(`${method} ${path}`);
    return Promise.resolve(
      path.includes('refused') ? { kind: 'failed', status: 403 } : { kind: 'ok', value: undefined },
    );
  },
}));
vi.mock('../shell/form-result', () => ({
  finish: (outcome: unknown) => Promise.resolve(outcome),
  refuse: (_back: string, key: string) => Promise.resolve({ refused: key }),
}));

const { giveRole } = await import('./actions');

const form = (people: readonly string[]): FormData => {
  const data = new FormData();
  data.set('back', '/access?tab=roles');
  data.set('roleKey', 'work-hr-officer');
  for (const id of people) data.append('membershipId', id);
  return data;
};

beforeEach(() => {
  sent.length = 0;
});

describe('giving a role', () => {
  it('gives it to each person ticked, and stops at the first refusal', async () => {
    await giveRole(form(['a', 'b']));
    expect(sent).toEqual([
      'PUT /identity/members/a/work-roles/work-hr-officer',
      'PUT /identity/members/b/work-roles/work-hr-officer',
    ]);
    sent.length = 0;
    const outcome = await giveRole(form(['refused', 'c']));
    expect(sent).toHaveLength(1);
    expect(outcome).toEqual({ kind: 'failed', status: 403 });
  });

  it('asks for someone when nobody is ticked', async () => {
    expect(await giveRole(form([]))).toEqual({ refused: 'admin.users.pickSomeone' });
    expect(sent).toEqual([]);
  });
});
