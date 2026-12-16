import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';

import type { ServerAction } from '../shell/form-kit';
import type { Translate } from '../shell/locale';
import { Panel } from '../shell/page-parts';
import { BUTTON_OUTLINE } from '../shell/page-tabs';
import type { UiIconName } from '../shell/ui-icons';

/**
 * A section of the profile (owner pick 16 Dec 2026, design B): its icon, its title and a small
 * "+ Add" (or "Change") button that opens its form in place, instead of a separate form card and a
 * separate entry in a bar of links above the page.
 */
export const ProfileSection = ({
  id,
  icon,
  title,
  open,
  openLabel,
  openTitle,
  openHref,
  children,
}: {
  readonly id: string;
  readonly icon: UiIconName;
  readonly title: string;
  /** Whether the section's form is showing. */
  readonly open: boolean;
  /** The button that opens the form, absent for a reader who may not use it. */
  readonly openLabel?: string | undefined;
  /** What the button does, in full, for a screen reader and as its tooltip. */
  readonly openTitle?: string | undefined;
  readonly openHref: string;
  readonly children: ReactNode;
}): ReactNode => (
  <div id={id} className="scroll-mt-24">
    <Panel
      icon={icon}
      title={title}
      actions={
        openLabel === undefined || open ? undefined : (
          <a
            href={`${openHref}#${id}`}
            {...(openTitle === undefined ? {} : { title: openTitle, 'aria-label': openTitle })}
            className="rounded-lg border border-border px-3 py-1.5 text-sm font-semibold text-primary hover:bg-muted"
          >
            {openLabel}
          </a>
        )
      }
    >
      {children}
    </Panel>
  </div>
);

/** A section's form, opened in place, with a way to close it again. */
export const OpenForm = ({
  t,
  action,
  back,
  submitLabel,
  description,
  children,
}: {
  readonly t: Translate;
  readonly action: ServerAction;
  readonly back: string;
  readonly submitLabel: string;
  readonly description?: string;
  readonly children: ReactNode;
}): ReactNode => (
  <form
    action={action}
    className="flex flex-col gap-4 rounded-xl border border-border bg-muted/40 p-4"
  >
    <input type="hidden" name="back" value={back} />
    {description === undefined ? null : (
      <p className="text-sm text-muted-foreground">{description}</p>
    )}
    {children}
    <div className="flex flex-wrap gap-2">
      <Button type="submit">{submitLabel}</Button>
      <a href={back} className={BUTTON_OUTLINE}>
        {t('admin.person.card.cancel')}
      </a>
    </div>
  </form>
);

/** The page's address with one section's form open. */
export const opener = (back: string, form: string): string => `${back}&add=${form}`;
