import type { ReactNode } from 'react';
import { Button, Card } from '@munaxa/ui';
import type { CorrectionView } from '@work/attendance/contracts';

import { decideCorrection } from './correction-decision-actions';
import { instant } from './exact';
import { attendanceTranslator, type Language } from './locale';

/**
 * Approve or reject an employee's request to fix a missed punch (owner, 10 Dec 2026).
 *
 * Rendered for a correction still `requested`, and only when the page says the reader holds
 * `attendance.correct.approve`; otherwise nothing. Attendance itself refuses the person who asked
 * and anybody deciding their own day, so this page is never the control.
 */
export const CorrectionDecision = ({
  correction,
  language,
  back,
  canDecide,
}: {
  readonly correction: CorrectionView;
  readonly language: Language;
  readonly back: string;
  /** Whether the reader holds `attendance.correct.approve` (`holds(profile, ...)`). */
  readonly canDecide: boolean;
}): ReactNode => {
  if (correction.state !== 'requested' || !canDecide) return null;
  const t = attendanceTranslator(language);

  return (
    <form action={decideCorrection} className="flex flex-col gap-2">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="correctionId" value={correction.correctionId} />
      <input type="hidden" name="version" value={String(correction.version)} />
      <label className="sr-only" htmlFor={`note-${correction.correctionId}`}>
        {t('admin.correctionDecision.note')}
      </label>
      <input
        id={`note-${correction.correctionId}`}
        name="note"
        maxLength={1000}
        placeholder={t('admin.correctionDecision.note')}
        className="h-8 rounded-md border px-2 text-sm"
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decision" value="approve" size="sm">
          {t('admin.correctionDecision.approve')}
        </Button>
        <Button type="submit" name="decision" value="reject" size="sm" variant="outline">
          {t('admin.correctionDecision.reject')}
        </Button>
      </div>
    </form>
  );
};

/**
 * The employee's waiting requests on one day, each with what they asked for and why, for HR to
 * decide (owner, 10 Dec 2026). Nothing when none waits or the reader cannot decide them.
 */
export const WaitingRequests = ({
  corrections,
  language,
  back,
  canDecide,
  zone,
}: {
  readonly corrections: readonly CorrectionView[];
  readonly language: Language;
  readonly back: string;
  readonly canDecide: boolean;
  readonly zone: string;
}): ReactNode => {
  const waiting = corrections.filter((one) => one.state === 'requested');
  if (waiting.length === 0 || !canDecide) return null;
  const t = attendanceTranslator(language);

  return (
    <Card className="flex flex-col gap-4 p-6">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{t('admin.correctionDecision.title')}</h2>
        <p className="text-sm text-muted-foreground">{t('admin.correctionDecision.lead')}</p>
      </div>
      <ul className="flex flex-col gap-4">
        {waiting.map((one) => (
          <li key={one.correctionId} className="flex flex-col gap-2 rounded-md border p-4">
            <p className="font-medium">
              {t(`attendance.event.${one.proposedKind ?? 'clock_in'}`)}{' '}
              <bdi>{instant(one.proposedOccurredAt, language, zone)}</bdi>
            </p>
            <p className="text-sm">
              <bdi>{one.justification}</bdi>
            </p>
            <CorrectionDecision
              correction={one}
              language={language}
              back={back}
              canDecide={canDecide}
            />
          </li>
        ))}
      </ul>
    </Card>
  );
};
