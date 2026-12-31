import type { ReactNode } from 'react';

/**
 * Folder tabs (owner 22 Dec 2026, the one employee page): the picked tab is solid maroon with white
 * text, joined to the 4px maroon top edge of its tinted panel. Plain links (`?tab=`), so a tab is an
 * address that can be shared and reloaded, and works without a script.
 */

export interface FolderTab {
  readonly key: string;
  readonly label: string;
  readonly href: string;
}

export const FolderTabs = ({
  label,
  tabs,
  current,
  children,
}: {
  readonly label: string;
  readonly tabs: readonly FolderTab[];
  readonly current: string;
  readonly children: ReactNode;
}): ReactNode => (
  <div className="flex min-w-0 flex-col">
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-1">
        {tabs.map((tab) => (
          <li key={tab.key}>
            <a
              data-soft-link
              href={tab.href}
              aria-current={tab.key === current ? 'page' : undefined}
              className="work-folder-tab block rounded-t-xl px-5 py-2.5 text-[18px] font-semibold transition-colors"
            >
              {tab.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
    <div className="work-folder-panel flex min-w-0 flex-col gap-6 rounded-b-2xl rounded-se-2xl p-5 md:p-6">
      {children}
    </div>
  </div>
);
