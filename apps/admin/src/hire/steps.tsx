import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';

import type { Translate } from '../shell/locale';

import { HIRE_STEPS, type HireStep } from './steps-address';

/**
 * Where the person is in "New employee": three numbered steps, the finished ones ticked. Plain
 * markup, no script: the steps move on by the server's redirect, never by the browser.
 */
export const HireSteps = ({
  t,
  current,
}: {
  readonly t: Translate;
  readonly current: HireStep;
}): ReactNode => {
  const at = current === 'done' ? HIRE_STEPS.length : HIRE_STEPS.indexOf(current);
  return (
    <ol className="flex flex-wrap items-center gap-3" aria-label={t('admin.hire.stepsLabel')}>
      {HIRE_STEPS.map((step, index) => {
        const done = index < at;
        const here = index === at;
        return (
          <li
            key={step}
            className="flex items-center gap-2 text-sm"
            {...(here ? { 'aria-current': 'step' as const } : {})}
          >
            <span
              className={
                done || here
                  ? 'flex size-7 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground'
                  : 'flex size-7 items-center justify-center rounded-full border border-border text-muted-foreground'
              }
            >
              {done ? '✓' : index + 1}
            </span>
            <span className={here ? 'font-medium' : 'text-muted-foreground'}>
              {t(`admin.hire.step.${step}`)}
            </span>
            {index < HIRE_STEPS.length - 1 ? (
              <span aria-hidden="true" className="mx-1 h-px w-6 bg-border" />
            ) : null}
          </li>
        );
      })}
    </ol>
  );
};

/** The last page: who was hired, and where each part of their record now lives. */
export const HireSummary = ({
  t,
  language,
  name,
  employmentNumber,
  personId,
  employmentId,
}: {
  readonly t: Translate;
  readonly language: string;
  readonly name: string | undefined;
  readonly employmentNumber: string | undefined;
  readonly personId: string | undefined;
  readonly employmentId: string | undefined;
}): ReactNode => {
  const links = [
    personId === undefined
      ? undefined
      : { href: `/people/${encodeURIComponent(personId)}?lang=${language}`, key: 'person' },
    employmentId === undefined
      ? undefined
      : { href: `/employment/${encodeURIComponent(employmentId)}?lang=${language}`, key: 'job' },
    { href: `/people/hire?lang=${language}`, key: 'another' },
  ].filter((link) => link !== undefined);
  return (
    <Card className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{t('admin.hire.done.title')}</h2>
        <p className="text-sm">
          {name === undefined ? t('admin.hire.done.lead') : `${name}: ${t('admin.hire.done.lead')}`}
        </p>
        {employmentNumber === undefined ? null : (
          <p className="text-sm text-muted-foreground">
            {t('admin.hire.done.number')} <bdi dir="ltr">{employmentNumber}</bdi>
          </p>
        )}
      </div>
      <ul className="flex flex-col gap-2 text-sm">
        {links.map((link) => (
          <li key={link.key}>
            <a className="underline underline-offset-4" href={link.href}>
              {t(`admin.hire.done.${link.key}`)}
            </a>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{t('admin.hire.done.next')}</p>
    </Card>
  );
};
