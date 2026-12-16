import type { ReactNode } from 'react';
import type { JobPerson } from '../shell/choices';
import { PersonName } from '../shell/job-name';
import { Card } from '@munaxa/ui';
import type {
  IssuedLetterView,
  LetterRequestView,
  LetterTemplateView,
} from '@work/letters/contracts';

import { StatBoard } from '../shell/stat-board';
import { Pill, type PillTone } from '../shell/page-tabs';
import type { Language, Translate } from '../shell/locale';
import type { LettersForDisplay } from './api';
import { textIn } from './locale';
import { RequestButtons } from './manage';

/**
 * Company > Letters, redesigned (owner, 13 Dec 2026): one big card for the requests waiting, four
 * plain figures, then the requests to decide or the letters issued, each issued letter with a link
 * that opens it.
 */

export interface BoardProps {
  readonly t: Translate;
  readonly lt: Translate;
  readonly language: Language;
  readonly back: string;
  readonly letters: LettersForDisplay;
  readonly names: ReadonlyMap<string, string>;
  /** The jobs with their pictures, for the face beside each name (owner test 16 Dec 2026). */
  readonly faces?: ReadonlyMap<string, JobPerson>;
  readonly canApprove: boolean;
  readonly canIssue: boolean;
  readonly today: string;
}

const WAITING = new Set(['requested', 'pending_approval', 'approved', 'failed']);

export const isWaiting = (request: LetterRequestView): boolean => WAITING.has(request.status);

const dayOf = (at: Date | string): string => new Date(at).toISOString().slice(0, 10);

const daysSince = (at: Date | string, today: string): number =>
  Math.max(
    0,
    Math.round(
      (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${dayOf(at)}T00:00:00Z`)) / 86_400_000,
    ),
  );

export const toneOf = (status: string): PillTone => {
  if (status === 'issued' || status === 'generated') return 'done';
  if (status === 'approved') return 'approved';
  if (status === 'rejected' || status === 'cancelled' || status === 'failed') return 'refused';
  return 'waiting';
};

const shortDate = (value: string): string => {
  const [year, month, day] = value.slice(0, 10).split('-');
  return `${day ?? ''}/${month ?? ''}/${year ?? ''}`;
};

export const LetterFigures = ({ t, language, letters, today }: BoardProps): ReactNode => {
  const waiting = letters.requests.filter(isWaiting);
  const month = today.slice(0, 7);
  const oldest = waiting.reduce<number | undefined>(
    (most, request) => Math.max(most ?? 0, daysSince(request.requestedAt, today)),
    undefined,
  );
  return (
    <StatBoard
      lead={{
        key: 'waiting',
        label: t('admin.letters.board.waiting'),
        value: waiting.length,
        hint: t('admin.letters.board.waitingHint'),
        action: {
          label: t('admin.letters.board.review'),
          href: `/letters?lang=${language}#requests`,
        },
      }}
      figures={[
        {
          key: 'issued',
          label: t('admin.letters.board.issuedMonth'),
          value: letters.issued.filter((one) => one.issuedAt.gregorian.slice(0, 7) === month)
            .length,
        },
        {
          key: 'rejected',
          label: t('admin.letters.board.rejectedMonth'),
          value: letters.requests.filter(
            (one) => one.status === 'rejected' && dayOf(one.requestedAt).slice(0, 7) === month,
          ).length,
        },
        {
          key: 'types',
          label: t('admin.letters.board.types'),
          value: letters.templates.filter((one) => one.active).length,
        },
        {
          key: 'oldest',
          label: t('admin.letters.board.oldest'),
          value:
            oldest === undefined
              ? undefined
              : t('admin.letters.board.days').replace('{days}', String(oldest)),
        },
      ]}
    />
  );
};

const nameMap = (templates: readonly LetterTemplateView[], language: Language) =>
  new Map(templates.map((one) => [one.letterTemplateId, textIn(one.name, language)]));

const Chip = ({ children }: { readonly children: ReactNode }): ReactNode => (
  <span className="inline-block rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium">
    {children}
  </span>
);

const OpenLink = ({
  t,
  language,
  letter,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly letter: IssuedLetterView;
}): ReactNode => (
  <a
    href={`/letters/issued/${letter.issuedLetterId}?lang=${language}`}
    className="text-sm font-semibold text-[#5b1a2b] hover:underline"
  >
    {t('admin.letters.open')}
  </a>
);

const Th = ({ children }: { readonly children?: ReactNode }): ReactNode => (
  <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{children}</th>
);

export const RequestsTable = (props: BoardProps): ReactNode => {
  const { t, lt, language, back, letters, names, canApprove, canIssue } = props;
  const letterName = nameMap(letters.templates, language);
  const issuedFor = new Map(letters.issued.map((one) => [one.letterRequestId, one]));
  if (letters.requests.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('admin.letters.noRequests')}</p>;
  }
  return (
    <Card id="requests" className="scroll-mt-24 overflow-x-auto p-0">
      <table className="w-full text-sm">
        <thead className="border-b border-border">
          <tr>
            <Th>{t('admin.letters.column.employee')}</Th>
            <Th>{t('admin.letters.column.letter')}</Th>
            <Th>{t('admin.letters.column.addressee')}</Th>
            <Th>{t('admin.letters.column.askedOn')}</Th>
            <Th>{t('admin.letters.column.status')}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {letters.requests.map((request) => {
            const issued = issuedFor.get(request.letterRequestId);
            return (
              <tr key={request.letterRequestId} className="border-t border-border">
                <td className="px-4 py-3 font-semibold">
                  {names.get(request.employmentId) ?? '—'}
                </td>
                <td className="px-4 py-3">
                  <Chip>{letterName.get(request.letterTemplateId) ?? '—'}</Chip>
                </td>
                <td className="px-4 py-3">{request.addressee ?? request.purpose ?? '—'}</td>
                <td className="px-4 py-3 tabular-nums">{shortDate(dayOf(request.requestedAt))}</td>
                <td className="px-4 py-3">
                  <Pill tone={toneOf(request.status)}>
                    {lt(`letters.status.${request.status}`)}
                  </Pill>
                </td>
                <td className="px-4 py-3 text-end">
                  {issued === undefined ? (
                    <RequestButtons
                      t={t}
                      back={back}
                      request={request}
                      canApprove={canApprove}
                      canIssue={canIssue}
                    />
                  ) : (
                    <OpenLink t={t} language={language} letter={issued} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
};

export const IssuedTable = ({ t, language, letters, names, faces }: BoardProps): ReactNode => {
  const letterName = nameMap(letters.templates, language);
  if (letters.issued.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('admin.letters.noIssued')}</p>;
  }
  return (
    <Card className="overflow-x-auto p-0">
      <table className="w-full text-sm">
        <thead className="border-b border-border">
          <tr>
            <Th>{t('admin.letters.column.reference')}</Th>
            <Th>{t('admin.letters.column.employee')}</Th>
            <Th>{t('admin.letters.column.letter')}</Th>
            <Th>{t('admin.letters.column.issuedOn')}</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {letters.issued.map((letter) => (
            <tr key={letter.issuedLetterId} className="border-t border-border">
              <td className="px-4 py-3 tabular-nums" dir="ltr">
                {letter.referenceNumber}
              </td>
              <td className="px-4 py-3">
                <PersonName
                  name={names.get(letter.employmentId) ?? '—'}
                  personId={faces?.get(letter.employmentId)?.personId}
                  photo={faces?.get(letter.employmentId)?.photo}
                />
              </td>
              <td className="px-4 py-3">
                <Chip>{letterName.get(letter.letterTemplateId) ?? '—'}</Chip>
              </td>
              <td className="px-4 py-3 tabular-nums">{shortDate(letter.issuedAt.gregorian)}</td>
              <td className="px-4 py-3 text-end">
                <OpenLink t={t} language={language} letter={letter} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
};
