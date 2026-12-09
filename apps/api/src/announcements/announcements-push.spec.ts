import { describe, expect, it } from 'vitest';
import type { AnnouncementRecord } from '@work/announcements';

import { PushSender } from '../notifications/push-sender.js';
import type { PushMessage } from '../notifications/push-transport.js';
import { announcementPush } from './announcements.composition.js';

/** ADR-0097: an announcement's push is its title and the start of its message, per language. */

const announcement = (body: { en?: string; ar?: string }): AnnouncementRecord => ({
  announcementId: '0193b3a0-0000-7000-8000-000000000001',
  title: { en: 'Office closed', ar: 'إغلاق المكتب' },
  body,
  audience: { kind: 'everyone', ids: [] },
  state: 'sent',
  publishAt: new Date('2026-12-08T09:00:00Z'),
  createdAt: new Date('2026-12-08T09:00:00Z'),
  createdBy: 'user:hr',
  updatedAt: new Date('2026-12-08T09:00:00Z'),
  version: 1,
});

describe('announcementPush', () => {
  it('shows English above Arabic, whatever the phone’s language (owner, 9 Dec 2026)', () => {
    const both = announcement({ en: 'Closed for maintenance.', ar: 'مغلق للصيانة.' });
    const expected = {
      title: 'Office closed · إغلاق المكتب',
      body: 'Closed for maintenance.\nمغلق للصيانة.',
      screen: 'announcements',
    };
    expect(announcementPush(both, 'ar-JO')).toEqual(expected);
    expect(announcementPush(both, 'en')).toEqual(expected);
    expect(announcementPush(announcement({ en: 'Closed.' }), 'ar').body).toBe('Closed.');
  });

  it('shows the start of a long message on one line', () => {
    const long = announcement({ en: `First line\n\n${'word '.repeat(60)}` });
    const { body } = announcementPush(long, 'en');
    expect(body).toHaveLength(160);
    expect(body.endsWith('…')).toBe(true);
    expect(body).not.toContain('\n');
  });
});

describe('PushSender.toPhones', () => {
  it('tells every phone, in batches, and never throws', async () => {
    const sent: PushMessage[] = [];
    const sender = new PushSender(
      { targetsOf: () => Promise.resolve([]), drop: () => Promise.resolve() },
      {
        name: 'test',
        send: (message) => {
          sent.push(message);
          return message.token.startsWith('x')
            ? Promise.reject(new Error('boom'))
            : Promise.resolve({ delivered: true });
        },
      },
      { info: () => undefined, warn: () => undefined },
    );
    const phones = Array.from({ length: 120 }, (_, index) => ({
      token: `${index === 3 ? 'x' : 't'}${String(index).padStart(40, '0')}`,
      ...(index % 2 === 0 ? { language: 'ar' } : {}),
    }));
    await sender.toPhones(
      phones,
      'announcement',
      (language) => announcementPush(announcement({ en: 'Hi', ar: 'مرحبا' }), language),
      'corr-1',
    );
    expect(sent).toHaveLength(120);
    expect(sent.every((one) => one.body === 'Hi\nمرحبا')).toBe(true);
    expect(sent.every((one) => one.screen === 'announcements')).toBe(true);
  });
});
