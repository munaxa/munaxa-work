import { describe, expect, it } from 'vitest';
import { uuidV7 } from '@work/kernel';

import { ask, attempt, harnessFor, HR, send, START } from './announcements-test-harness.js';
import { AnnouncementsPermissions } from './announcements-permissions.js';
import type {
  AnnouncementPageView,
  AnnouncementView,
  MyAnnouncementView,
} from '../contracts/views.js';

const EMPLOYEE = 'user:announcements-employee';
const SALES = uuidV7();
const AMMAN = uuidV7();

type Saved = { announcementId: string; state: string; version: number };
type Mine = { items: MyAnnouncementView[] };

const given = () => {
  const harness = harnessFor();
  harness.me.reader = { membershipId: uuidV7(), unitIds: [SALES], siteIds: [AMMAN] };
  const write = (overrides: Record<string, unknown> = {}) =>
    harness.as(HR, () =>
      send<Saved>(harness, {
        commandName: 'announcements.create',
        title: { en: 'Office closed Thursday', ar: 'إغلاق المكتب يوم الخميس' },
        body: { en: 'The office is closed for maintenance.' },
        audience: { kind: 'everyone', ids: [] },
        delivery: 'now',
        ...overrides,
      }),
    );
  const mine = () =>
    harness.as(EMPLOYEE, () => ask<Mine>(harness, { queryName: 'announcements.mine' }));
  return { harness, write, mine };
};

describe('HR writes an announcement; employees read it', () => {
  it('sends now: the phones are told once and the reader sees it unread', async () => {
    const { harness, write, mine } = given();
    const { announcementId, state } = await write();
    expect(state).toBe('sent');
    expect(harness.pushed.map((sent) => sent.announcementId)).toEqual([announcementId]);
    const { items } = await mine();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      announcementId,
      read: false,
      title: { en: 'Office closed Thursday' },
    });
  });

  it('opening it takes the dot off for that reader only', async () => {
    const { harness, write, mine } = given();
    const { announcementId } = await write();
    await harness.as(EMPLOYEE, () =>
      send(harness, { commandName: 'announcements.mark-read', announcementId }),
    );
    expect((await mine()).items[0]?.read).toBe(true);
    harness.me.reader = { membershipId: uuidV7(), unitIds: [], siteIds: [] };
    expect((await mine()).items[0]?.read).toBe(false);
  });

  it('a draft reaches nobody until it is sent', async () => {
    const { harness, write, mine } = given();
    const draft = await write({ delivery: 'draft' });
    expect(draft.state).toBe('draft');
    expect(harness.pushed).toHaveLength(0);
    expect((await mine()).items).toHaveLength(0);
    const sent = await harness.as(HR, () =>
      send<Saved>(harness, {
        commandName: 'announcements.update',
        announcementId: draft.announcementId,
        expectedVersion: draft.version,
        title: { en: 'Office closed Thursday' },
        body: { en: 'Closed.' },
        audience: { kind: 'everyone', ids: [] },
        delivery: 'now',
      }),
    );
    expect(sent).toMatchObject({ state: 'sent', version: 2 });
    expect(harness.pushed).toHaveLength(1);
    expect((await mine()).items[0]?.body).toEqual({ en: 'Closed.' });
  });

  it('a scheduled one appears from its time and is pushed exactly once', async () => {
    const { harness, write, mine } = given();
    const at = new Date(START.getTime() + 3_600_000).toISOString();
    const { state } = await write({ delivery: 'later', publishAt: at });
    expect(state).toBe('scheduled');
    expect((await mine()).items).toHaveLength(0);
    harness.clock.now = new Date(START.getTime() + 3_700_000);
    expect((await mine()).items).toHaveLength(1);
    await mine();
    expect(harness.pushed).toHaveLength(1);
  });

  it('reaches only the departments or sites it names', async () => {
    const { write, mine } = given();
    await write({ audience: { kind: 'units', ids: [uuidV7()] } });
    await write({ audience: { kind: 'sites', ids: [AMMAN] }, title: { en: 'Amman only' } });
    await write({
      audience: { kind: 'units', ids: [SALES.toUpperCase()] },
      title: { en: 'Sales' },
    });
    const titles = (await mine()).items.map((item) => item.title.en);
    expect(titles.sort()).toEqual(['Amman only', 'Sales']);
  });

  it('a reader nobody can place sees nothing and cannot mark one read', async () => {
    const { harness, write, mine } = given();
    const { announcementId } = await write();
    delete harness.me.reader;
    expect((await mine()).items).toHaveLength(0);
    const refused = await harness.as(EMPLOYEE, () =>
      attempt(harness, { commandName: 'announcements.mark-read', announcementId }),
    );
    expect(JSON.stringify(refused)).toContain('announcement_reader_unknown');
  });

  it('cannot mark read one that is not meant for the reader', async () => {
    const { harness, write } = given();
    const { announcementId } = await write({ audience: { kind: 'sites', ids: [uuidV7()] } });
    const refused = await harness.as(EMPLOYEE, () =>
      attempt(harness, { commandName: 'announcements.mark-read', announcementId }),
    );
    expect(refused.ok ? 'ok' : refused.error.kind).toBe('not_found');
  });
});

describe('the rules HR meets', () => {
  it('needs a title and a message in one language, and a real audience', async () => {
    const { write } = given();
    await expect(write({ title: { en: '  ' } })).rejects.toThrow('announcement_title_missing');
    await expect(write({ body: {} })).rejects.toThrow('announcement_body_missing');
    await expect(write({ title: { ar: 'x'.repeat(121) } })).rejects.toThrow(
      'announcement_title_too_long',
    );
    await expect(write({ audience: { kind: 'units', ids: [] } })).rejects.toThrow(
      'announcement_audience_empty',
    );
    await expect(write({ audience: { kind: 'units', ids: ['nope'] } })).rejects.toThrow(
      'announcement_audience_invalid',
    );
  });

  it('a later send needs a time ahead and within a year', async () => {
    const { write } = given();
    await expect(write({ delivery: 'later' })).rejects.toThrow('announcement_time_invalid');
    await expect(write({ delivery: 'later', publishAt: START.toISOString() })).rejects.toThrow(
      'announcement_time_past',
    );
    const far = new Date(START.getTime() + 400 * 86_400_000).toISOString();
    await expect(write({ delivery: 'later', publishAt: far })).rejects.toThrow(
      'announcement_time_too_far',
    );
  });

  it('a sent one is never edited, only withdrawn, which takes it off every list', async () => {
    const { harness, write, mine } = given();
    const { announcementId, version } = await write();
    const edit = await harness.as(HR, () =>
      attempt(harness, {
        commandName: 'announcements.update',
        announcementId,
        expectedVersion: version,
        title: { en: 'Changed' },
        body: { en: 'Changed' },
        audience: { kind: 'everyone', ids: [] },
        delivery: 'now',
      }),
    );
    expect(JSON.stringify(edit)).toContain('announcement_already_sent');
    await harness.as(HR, () =>
      send(harness, {
        commandName: 'announcements.withdraw',
        announcementId,
        expectedVersion: version,
      }),
    );
    expect((await mine()).items).toHaveLength(0);
    const again = await harness.as(HR, () =>
      attempt(harness, {
        commandName: 'announcements.withdraw',
        announcementId,
        expectedVersion: 2,
      }),
    );
    expect(JSON.stringify(again)).toContain('announcement_already_withdrawn');
  });

  it('refuses a change made from an old copy', async () => {
    const { harness, write } = given();
    const { announcementId } = await write({ delivery: 'draft' });
    const stale = await harness.as(HR, () =>
      attempt(harness, {
        commandName: 'announcements.withdraw',
        announcementId,
        expectedVersion: 7,
      }),
    );
    expect(stale.ok ? 'ok' : stale.error.kind).toBe('conflict');
  });

  it('lists what HR sent with no read count, and counts an audience', async () => {
    const { harness, write } = given();
    await write();
    await write({ delivery: 'draft' });
    const page = await harness.as(HR, () =>
      ask<AnnouncementPageView>(harness, { queryName: 'announcements.list' }),
    );
    expect(page.total).toBe(2);
    expect(Object.keys(page.items[0] ?? {})).not.toContain('read');
    const drafts = await harness.as(HR, () =>
      ask<AnnouncementPageView>(harness, { queryName: 'announcements.list', state: 'draft' }),
    );
    expect(drafts.items.map((item: AnnouncementView) => item.state)).toEqual(['draft']);
    const size = await harness.as(HR, () =>
      ask<{ people?: number }>(harness, {
        queryName: 'announcements.audience-size',
        audience: { kind: 'units', ids: [SALES, uuidV7()] },
      }),
    );
    expect(size.people).toBe(2);
  });

  it('an employee cannot write or list HR’s announcements', async () => {
    const harness = harnessFor({ permissions: [AnnouncementsPermissions.readOwn] });
    const refused = await harness.as(EMPLOYEE, () =>
      attempt(harness, {
        commandName: 'announcements.create',
        title: { en: 'x' },
        body: { en: 'x' },
        audience: { kind: 'everyone', ids: [] },
        delivery: 'now',
      }),
    );
    expect(refused.ok ? 'ok' : refused.error.kind).toBe('forbidden');
    const listed = await harness.as(EMPLOYEE, () =>
      harness.dispatcher.ask({ queryName: 'announcements.list' }),
    );
    expect(listed.ok ? 'ok' : listed.error.kind).toBe('forbidden');
  });
});
