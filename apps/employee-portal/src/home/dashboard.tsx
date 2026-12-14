import type { ReactNode } from 'react';

import { Icon, type IconName } from '../shell/icons';
import { named, type Language, type Translate } from '../shell/locale';
import { Empty, Panel, StatusPill } from '../shell/page-parts';
import { tabHref } from '../shell/portal-tabs';
import type { LeaveRequestView, LeaveTypeView } from '../leave/views';
import { shortDate, statusOf, type MyAnnouncement } from './figures';

/** The things an employee does most, large enough for a thumb on a phone. */
/**
 * The start of an announcement, for a one-line preview. Only one line shows, so sending the whole
 * text made the home page heavier for nothing (2026-12-13 speed audit, item 9).
 */
const PREVIEW_CHARACTERS = 160;
const preview = (text: string): string =>
  text.length <= PREVIEW_CHARACTERS ? text : `${text.slice(0, PREVIEW_CHARACTERS).trimEnd()}…`;

export const QuickActions = ({
  t,
  language,
}: {
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const actions: readonly { key: string; icon: IconName; href: string }[] = [
    { key: 'request', icon: 'calendarPlus', href: tabHref('requests', language, '/new') },
    { key: 'overtime', icon: 'timer', href: `${tabHref('claims', language)}#overtime` },
    {
      key: 'reimbursement',
      icon: 'fileText',
      href: `${tabHref('claims', language)}#reimbursement`,
    },
    { key: 'clockIns', icon: 'clock', href: tabHref('attendance', language) },
  ];

  return (
    <Panel icon="zap" title={t('ui.home.quickActions')}>
      <ul className="grid grid-cols-2 gap-3">
        {actions.map((action, index) => (
          <li key={action.key}>
            <a
              href={action.href}
              className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl px-3 py-3 text-center text-sm font-semibold ${
                index === 0
                  ? 'bg-primary text-primary-foreground shadow-md'
                  : 'border border-border bg-card text-foreground hover:border-primary/40 hover:text-primary'
              }`}
            >
              <Icon name={action.icon} size={26} />
              {t(`portal.quick.${action.key}`)}
            </a>
          </li>
        ))}
      </ul>
    </Panel>
  );
};

/** The latest few requests, each a line with its type, its first day and where it stands. */
export const LatestRequests = ({
  requests,
  types,
  t,
  language,
}: {
  readonly requests: readonly LeaveRequestView[];
  readonly types: readonly LeaveTypeView[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode => {
  const shown = requests
    .filter((request) => request.state !== 'withdrawn' && request.state !== 'cancelled')
    .slice(0, 4);

  return (
    <Panel
      icon="listChecks"
      title={t('home.latestRequests')}
      more={{ href: tabHref('requests', language), label: t('home.allRequests') }}
    >
      {shown.length === 0 ? (
        <Empty icon="requests">{t('mine.noRequests')}</Empty>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {shown.map((request) => (
            <li key={request.leaveRequestId}>
              <a
                href={`${tabHref('requests', language)}#request-${request.leaveRequestId}`}
                className="flex items-center gap-3 py-3 hover:text-primary"
              >
                <span className="me-tile-icon me-tone-rose inline-flex size-9 shrink-0 items-center justify-center rounded-full">
                  <Icon name="calendar" size={18} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:items-center sm:gap-3">
                  <span className="min-w-0 flex-1 truncate font-semibold">
                    {named(
                      types.find((type) => type.leaveTypeId === request.leaveTypeId)?.name,
                      language,
                    ) ?? '—'}
                  </span>
                  <time
                    dateTime={request.fromDate}
                    className="text-xs text-muted-foreground sm:text-sm sm:text-foreground"
                    dir="ltr"
                  >
                    {request.fromDate}
                  </time>
                </span>
                <StatusPill status={statusOf(request.state)}>
                  {t(`leave.state.${request.state}`)}
                </StatusPill>
                <Icon name="chevronEnd" size={16} className="rtl:-scale-x-100" />
              </a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
};

/** The two newest announcements, a dot on the unopened ones. */
export const LatestAnnouncements = ({
  items,
  t,
  language,
}: {
  readonly items: readonly MyAnnouncement[] | undefined;
  readonly t: Translate;
  readonly language: Language;
}): ReactNode =>
  items === undefined ? null : (
    <Panel
      icon="megaphone"
      title={t('announcements.heading')}
      more={{ href: tabHref('announcements', language), label: t('ui.seeAll') }}
    >
      {items.length === 0 ? (
        <Empty icon="megaphone">{t('announcements.empty')}</Empty>
      ) : (
        <ul className="flex flex-col divide-y divide-border">
          {items.slice(0, 3).map((item) => (
            <li key={item.announcementId}>
              <a
                href={`${tabHref('announcements', language)}#a-${item.announcementId}`}
                className="flex items-start gap-3 py-3 hover:text-primary"
              >
                <span className="me-tile-icon me-tone-rose inline-flex size-9 shrink-0 items-center justify-center rounded-full">
                  <Icon name="fileText" size={18} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-semibold">
                    {named(item.title, language) ?? ''}
                  </span>
                  <span className="line-clamp-1 text-sm text-muted-foreground">
                    {preview(named(item.body, language) ?? '')}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
                  {shortDate(item.sentAt, language)}
                  {item.read ? null : (
                    <span
                      className="size-2 rounded-full bg-red-600"
                      aria-label={t('announcements.unread')}
                    />
                  )}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
