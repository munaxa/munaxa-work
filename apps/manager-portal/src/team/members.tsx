import { Card, EmptyState } from '@munaxa/ui';
import type { ReactNode } from 'react';

import { named, type Language, type Translate } from '../shell/locale';
import type { EmploymentSummary } from './views';

/** The manager's direct reports, by name and employee number. Nothing else about them. */
export const Members = ({
  members,
  t,
  language,
}: {
  readonly members: readonly EmploymentSummary[];
  readonly t: Translate;
  readonly language: Language;
}): ReactNode =>
  members.length === 0 ? (
    <Card className="p-4">
      <EmptyState title={t('team.noMembers')} />
    </Card>
  ) : (
    <Card className="p-0">
      <ul className="divide-y">
        {members.map((member) => (
          <li key={member.employmentId} className="flex justify-between gap-3 p-3 text-sm">
            <span>{named(member.name, language) ?? t('team.unknownPerson')}</span>
            <span className="opacity-70">{member.employmentNumber}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
