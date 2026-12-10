import type { ReactNode } from 'react';

import type { WaitingItem } from '../home/waiting';
import { WaitingList } from '../home/waiting-list';
import type { Translate } from '../shell/locale';
import { Panel } from '../shell/page-parts';

/**
 * Leave and claims waiting for the reader (owner test 10 Dec 2026: "the page does not show count,
 * all is zeros"). They keep their own steps (company doctor, manager, HR) and never reach Workflow,
 * so the approval queue below never listed them. Each row opens the page where it is answered.
 */
export const LeaveWaitingSection = ({
  t,
  items,
}: {
  readonly t: Translate;
  readonly items: readonly WaitingItem[];
}): ReactNode =>
  items.length === 0 ? null : (
    <Panel
      icon="hourglass"
      title={t('admin.approvals.leaveWaiting')}
      actions={<span className="text-sm text-muted-foreground">{items.length}</span>}
    >
      <WaitingList t={t} items={items} />
    </Panel>
  );
