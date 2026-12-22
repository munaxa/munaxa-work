import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { PersonIdentifierView, PersonProfileView } from '@work/people/contracts';

import type { Translate } from '../shell/locale';
import { Panel } from '../shell/page-parts';
import { PanelCancel, SidePanel } from '../shell/side-panel';
import type { UiIconName } from '../shell/ui-icons';

/**
 * The pieces every box of the Personal tab shares (owner 22 Dec 2026): a box with its rows, and a
 * Change button that opens a side panel with Save and Cancel. Nothing changes until Save.
 */

export interface Row {
  readonly label: string;
  readonly value: string | undefined;
  /** Numbers and codes read left to right in Arabic too. */
  readonly ltr?: boolean;
}

export const InfoRows = ({
  t,
  rows,
}: {
  readonly t: Translate;
  readonly rows: readonly Row[];
}): ReactNode => (
  <dl className="grid gap-x-8 sm:grid-cols-2">
    {rows.map((row) => (
      <div
        key={row.label}
        className="flex items-baseline justify-between gap-4 border-t border-border py-2.5 text-sm"
      >
        <dt className="text-muted-foreground">{row.label}</dt>
        <dd className="text-end font-semibold">
          {row.value === undefined || row.value === '' ? (
            <span className="font-normal text-muted-foreground">
              {t('admin.personal.notGiven')}
            </span>
          ) : row.ltr === true ? (
            <bdi dir="ltr">{row.value}</bdi>
          ) : (
            <bdi>{row.value}</bdi>
          )}
        </dd>
      </div>
    ))}
  </dl>
);

/** A box of the Personal tab: its title, its Change panel when allowed, and its rows. */
export const InfoBox = ({
  id,
  icon,
  title,
  change,
  children,
}: {
  readonly id: string;
  readonly icon: UiIconName;
  readonly title: string;
  readonly change?: ReactNode;
  readonly children: ReactNode;
}): ReactNode => (
  <div id={id} className="scroll-mt-24">
    <Panel icon={icon} title={title} actions={change}>
      {children}
    </Panel>
  </div>
);

/** "Change": a side panel holding one form, with Save and Cancel at its foot. */
export const ChangePanel = ({
  t,
  title,
  action,
  hidden,
  children,
  wide = false,
  label,
}: {
  readonly t: Translate;
  /** The button's own words, when it adds rather than changes. */
  readonly label?: string;
  readonly title: string;
  readonly action: (form: FormData) => Promise<void>;
  readonly hidden: Readonly<Record<string, string | undefined>>;
  readonly children: ReactNode;
  readonly wide?: boolean;
}): ReactNode => (
  <SidePanel
    label={label ?? t('admin.personal.change')}
    title={title}
    closeLabel={t('admin.confirmDelete.cancel')}
    wide={wide}
  >
    <form action={action} className="flex flex-col gap-4">
      {Object.entries(hidden).map(([name, value]) =>
        value === undefined ? null : <input key={name} type="hidden" name={name} value={value} />,
      )}
      {children}
      <div className="flex flex-wrap justify-end gap-2">
        <PanelCancel label={t('admin.confirmDelete.cancel')} />
        <Button type="submit" size="sm">
          {t('admin.personal.save')}
        </Button>
      </div>
    </form>
  </SidePanel>
);

/** The number of a kind of document in force now: the primary one, else the latest. */
export const identifierOf = (
  profile: PersonProfileView,
  type: string,
): PersonIdentifierView | undefined => {
  const held = (profile.identifiers ?? []).filter(
    (one) => !one.withdrawn && one.identifierType === type,
  );
  return held.find((one) => one.isPrimary) ?? held.at(-1);
};

/** The number as the reader may see it: whole for a holder of the value right, else masked. */
export const shownNumber = (identifier: PersonIdentifierView | undefined): string | undefined =>
  identifier === undefined ? undefined : (identifier.value ?? identifier.maskedValue);

/** The hidden fields that tell the save which number is in force now. */
export const identifierHidden = (
  type: string,
  identifier: PersonIdentifierView | undefined,
): Readonly<Record<string, string | undefined>> => ({
  [`${type}.id`]: identifier?.identifierId,
  [`${type}.version`]: identifier === undefined ? undefined : String(identifier.version),
});
