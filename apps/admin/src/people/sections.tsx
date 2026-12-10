import type { ReactNode } from 'react';
import type { DuplicateCandidateView } from '@work/people/contracts';

import { NoteList, Panel } from '../shell/page-parts';
import { UiIcon } from '../shell/ui-icons';

import type { Language } from './locale';

/**
 * The sections of the people screen, one component each.
 *
 * Split from the page so neither outgrows the size and complexity budgets the standards set — and
 * because each of these is the answer to a different question, which is exactly the seam a reader
 * wants.
 *
 * Two things this screen does deliberately:
 *
 * **It says when something is hidden.** A person whose sensitive fields were withheld renders a
 * note saying so, rather than a blank cell that reads as missing data. The API states it
 * (`sensitiveWithheld`) precisely so a screen does not have to guess.
 *
 * **It shows no identifier at all.** Not even the masked form. A register listing is a screen
 * somebody leaves open on a shared desk, and the last four digits of a national identifier are
 * still four digits of one. The masked value belongs on a person's own page, behind a deliberate
 * navigation.
 */

export type Translate = (key: string) => string;

interface SectionProps {
  readonly t: Translate;
  readonly language: Language;
}

/**
 * The review queue.
 *
 * It shows the *reason* and the confidence rather than the values that matched, for the same
 * reason the refusal does: a screen listing "these two share national identifier 1234567890" would
 * put a national identifier on a page that is, by construction, shown to somebody who is not sure
 * whose it is.
 */
export const DuplicatesSection = ({
  t,
  duplicates,
}: Pick<SectionProps, 't'> & {
  readonly duplicates: readonly DuplicateCandidateView[];
}): ReactNode => (
  <Panel icon="layers" title={t('people.label.duplicates')}>
    <p className="-mt-2 text-sm text-muted-foreground">{t('people.hint.duplicatesNeedReview')}</p>
    {duplicates.length === 0 ? (
      <p className="work-pill-success flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium">
        <UiIcon name="circleCheck" size={20} />
        {t('people.empty.duplicates')}
      </p>
    ) : (
      <ul className="flex flex-col gap-2">
        {duplicates.map((candidate) => (
          <li
            key={candidate.candidateId}
            className="flex flex-col gap-1 rounded-xl border border-border px-4 py-3 text-sm"
          >
            <span className="font-medium">{t(`people.duplicate.reason.${candidate.reason}`)}</span>
            <span className="text-xs text-muted-foreground">
              {t('people.label.confidence')}: {String(candidate.confidence)}% ·{' '}
              {t(`people.duplicate.${candidate.status}`)}
            </span>
          </li>
        ))}
      </ul>
    )}
  </Panel>
);

/** What this register does not hold, stated on the screen rather than only in a document. */
export const BoundariesSection = ({
  t,
  title,
}: Pick<SectionProps, 't'> & { readonly title: string }): ReactNode => (
  <Panel icon="info" title={title}>
    <NoteList
      items={[
        t('people.hint.identityIsPermanent'),
        t('people.hint.noEmployment'),
        t('people.hint.identifierMasked'),
      ]}
    />
  </Panel>
);
