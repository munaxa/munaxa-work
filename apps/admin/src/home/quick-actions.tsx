import type { ReactNode } from 'react';

import type { Translate } from '../shell/locale';
import { BUTTON_OUTLINE } from '../shell/page-tabs';
import { holds, type SessionProfile } from '../shell/session-profile';

/** Home's quick actions (owner, 13 Dec 2026): each shown only to a reader who may do it. */

interface QuickAction {
  readonly key: string;
  readonly href: string;
  readonly permission: string;
}

const QUICK: readonly QuickAction[] = [
  { key: 'addEmployee', href: '/employment/new', permission: 'employment.employment.manage' },
  { key: 'giveLogin', href: '/access?who=employees', permission: 'identity.membership.manage' },
  { key: 'fixPunch', href: '/attendance?view=exceptions', permission: 'attendance.read' },
  { key: 'payMonth', href: '/payroll?view=periods', permission: 'payroll.manage' },
  { key: 'issueLetter', href: '/letters/issue', permission: 'letter.issue' },
  { key: 'handOver', href: '/assets?view=with', permission: 'assets.asset.read' },
  { key: 'announce', href: '/announcements/new', permission: 'announcements.announcement.manage' },
  { key: 'reports', href: '/reports', permission: 'employment.export' },
];

export const QuickActions = ({
  t,
  language,
  profile,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly profile: SessionProfile | undefined;
}): ReactNode => {
  const shown = QUICK.filter((action) => holds(profile, action.permission));
  if (shown.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold text-[#5b1a2b]">{t('admin.home.quick.title')}</h2>
      <div className="flex flex-wrap gap-3">
        {shown.map((action) => (
          <a
            key={action.key}
            href={`${action.href}${action.href.includes('?') ? '&' : '?'}lang=${language}`}
            className={BUTTON_OUTLINE}
          >
            {t(`admin.home.quick.${action.key}`)}
          </a>
        ))}
      </div>
    </section>
  );
};
