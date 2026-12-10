import type { ReactNode } from 'react';

import { AnnouncementItem, type AnnouncementPart } from '../../announcements/announcement-item';
import type { MyAnnouncement } from '../../home/figures';
import { apiGet } from '../../shell/api';
import type { Language } from '../../shell/locale';
import { mePage, single, type MeContext } from '../../shell/me-page';
import { Empty, PageBanner, Panel } from '../../shell/page-parts';
import { tabHref } from '../../shell/portal-tabs';

/** Each language HR wrote, English first (owner decision, 9 Dec 2026: both, whatever the page's). */
const partsOf = (item: MyAnnouncement): readonly AnnouncementPart[] =>
  (['en', 'ar'] as const)
    .filter((lang) => (item.title[lang] ?? '') !== '' || (item.body[lang] ?? '') !== '')
    .map((lang) => ({ lang, title: item.title[lang] ?? '', body: item.body[lang] ?? '' }));

const sentText = (iso: string, language: Language): string =>
  new Intl.DateTimeFormat(`${language === 'ar' ? 'ar-JO' : 'en-GB'}-u-nu-latn`, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Amman',
  }).format(new Date(iso));

/** How many there are, and newest or oldest first. */
const OrderBar = ({
  count,
  oldest,
  t,
  language,
}: {
  readonly count: number;
  readonly oldest: boolean;
  readonly t: MeContext['t'];
  readonly language: MeContext['language'];
}): ReactNode => {
  const base = tabHref('announcements', language);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="me-chip" aria-current="page">
        {t('ui.announcements.all')}
        <span className="me-chip-count">{count}</span>
      </span>
      <nav aria-label={t('ui.announcements.order')} className="flex gap-2">
        {(['newest', 'oldest'] as const).map((order) => (
          <a
            key={order}
            href={order === 'newest' ? base : `${base}&sort=oldest`}
            aria-current={(order === 'oldest') === oldest ? 'page' : undefined}
            className="me-chip"
          >
            {t(`ui.announcements.${order}`)}
          </a>
        ))}
      </nav>
    </div>
  );
};

/**
 * The company's announcements meant for the reader (owner mockup, 10 Dec 2026): all of them,
 * newest or oldest first, each a card that opens in place to both languages. A red dot marks
 * the ones not yet opened. No "important" flag or star (owner, 10 Dec 2026).
 */
const AnnouncementsPage = async ({ t, language, parameters }: MeContext): Promise<ReactNode> => {
  const mine = await apiGet<{ readonly items: readonly MyAnnouncement[] }>('/me/announcements');
  const oldest = single(parameters['sort']) === 'oldest';
  const items = [...(mine.kind === 'ok' ? mine.value.items : [])].sort((a, b) =>
    oldest ? a.sentAt.localeCompare(b.sentAt) : b.sentAt.localeCompare(a.sentAt),
  );

  return (
    <>
      <PageBanner
        icon="megaphone"
        title={t('announcements.heading')}
        lead={t('ui.announcements.lead')}
      />
      {mine.kind === 'forbidden' ? (
        <Panel title={t('announcements.heading')}>
          <Empty icon="megaphone">{t('announcements.notOffered')}</Empty>
        </Panel>
      ) : (
        <>
          <OrderBar count={items.length} oldest={oldest} t={t} language={language} />
          {items.length === 0 ? (
            <Panel title={t('announcements.heading')}>
              <Empty icon="megaphone">{t('announcements.empty')}</Empty>
            </Panel>
          ) : (
            <ul className="flex flex-col gap-3">
              {items.map((item, index) => (
                <AnnouncementItem
                  key={item.announcementId}
                  announcementId={item.announcementId}
                  title={partsOf(item)[0]?.title ?? ''}
                  meta={`${t('announcements.from')} · ${sentText(item.sentAt, language)}`}
                  parts={partsOf(item)}
                  read={item.read}
                  open={index === 0}
                  unreadLabel={t('announcements.unread')}
                  sender={t('ui.announcements.sender')}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
};

export default mePage('announcements', AnnouncementsPage);
