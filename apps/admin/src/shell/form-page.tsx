import type { ReactNode } from 'react';

import { FlashBanner } from './form-kit';
import type { Flash } from './form-result';
import { directionOf, type Language } from './locale';

/**
 * The frame of every page that is one task: a way back, what the task is, what happened to the last
 * attempt, and the form. Direction and language are set on the frame so an Arabic page is right to
 * left from its first element.
 */
export const FormPage = ({
  language,
  backHref,
  backLabel,
  title,
  lead,
  flash,
  children,
}: {
  readonly language: Language;
  readonly backHref: string;
  readonly backLabel: string;
  readonly title: string;
  readonly lead?: string;
  readonly flash: Flash | undefined;
  readonly children: ReactNode;
}): ReactNode => (
  <div
    dir={directionOf(language)}
    lang={language}
    className="mx-auto flex max-w-3xl flex-col gap-6 p-8"
  >
    <header className="flex flex-col gap-1">
      <a className="text-sm underline underline-offset-4" href={backHref}>
        {backLabel}
      </a>
      <h1 className="text-2xl font-semibold">{title}</h1>
      {lead === undefined ? null : <p className="text-sm text-muted-foreground">{lead}</p>}
    </header>
    <FlashBanner flash={flash} language={language} />
    {children}
  </div>
);
