import { Section } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { AnnouncementItem } from '../../announcements/announcement-item';
import { apiGet } from '../../shell/api';
import type { Language } from '../../shell/locale';
import { mePage, type MeContext } from '../../shell/me-page';

/** One announcement meant for the reader, as `GET /me/announcements` answers it. */
interface MyAnnouncement {
  readonly announcementId: string;
  readonly title: { readonly en?: string; readonly ar?: string };
  readonly body: { readonly en?: string; readonly ar?: string };
  readonly sentAt: string;
  readonly read: boolean;
}

const inLanguage = (
  text: { readonly en?: string; readonly ar?: string },
  language: Language,
): string => (language === 'ar' ? (text.ar ?? text.en) : (text.en ?? text.ar)) ?? '';

const sentText = (iso: string, language: Language): string =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-JO' : 'en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

/**
 * The company's announcements meant for the reader (owner, 8 Dec 2026), the same ones the app
 * shows: newest first and open in full, a red dot on the ones not yet opened.
 */
const AnnouncementsPage = async ({ t, language }: MeContext): Promise<ReactNode> => {
  const mine = await apiGet<{ readonly items: readonly MyAnnouncement[] }>('/me/announcements');
  const items = mine.kind === 'ok' ? mine.value.items : [];

  return (
    <Section title={t('announcements.heading')}>
      {mine.kind === 'forbidden' ? (
        <p className="text-sm text-muted-foreground">{t('announcements.notOffered')}</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('announcements.empty')}</p>
      ) : (
        <ul className="flex flex-col">
          {items.map((item, index) => (
            <AnnouncementItem
              key={item.announcementId}
              announcementId={item.announcementId}
              title={inLanguage(item.title, language)}
              meta={`${t('announcements.from')} · ${sentText(item.sentAt, language)}`}
              body={inLanguage(item.body, language)}
              read={item.read}
              open={index === 0}
              unreadLabel={t('announcements.unread')}
            />
          ))}
        </ul>
      )}
    </Section>
  );
};

export default mePage('announcements', AnnouncementsPage);
