import type { ReactNode } from 'react';
import type { IssuedLetterView, LetterRequestView } from '@work/letters/contracts';

import type { Language } from '../shell/locale';
import {
  Cell,
  DASH,
  Isolated,
  NothingToShow,
  RecordSection,
  Row,
  Rows,
  Withheld,
  type SectionProps,
} from './record-frame';
import { dayOf, textIn } from './record-locale';
import type { EmployeeRecord } from './record-api';
import { isWaiting } from '../letters/board';

/**
 * The letters on a person's page (owner, 13 Dec 2026): every letter issued to them, each with a link
 * that opens it ready to print or save as PDF, and any request still waiting, with a link to it.
 */

const LINK = 'text-sm font-medium text-primary underline-offset-2 hover:underline';

type LetterProps = SectionProps & {
  readonly language: Language;
  readonly names: ReadonlyMap<string, string>;
};

const nameMap = (record: EmployeeRecord, language: Language): ReadonlyMap<string, string> =>
  new Map(
    (record.letterTypes ?? []).map((one) => [
      one.letterTemplateId,
      textIn(one.name, language) ?? one.code,
    ]),
  );

const IssuedRows = ({
  t,
  language,
  names,
  letters,
}: LetterProps & { readonly letters: readonly IssuedLetterView[] }): ReactNode => (
  <Rows
    headings={[
      t('admin.letters.column.letter'),
      t('letters.label.reference'),
      t('letters.label.issuedAt'),
      t('letters.label.locale'),
      t('letters.label.superseded'),
      '',
    ]}
  >
    {letters.map((letter) => (
      <Row key={letter.issuedLetterId}>
        <Cell>{names.get(letter.letterTemplateId) ?? DASH}</Cell>
        <Cell>
          <Isolated>{letter.referenceNumber}</Isolated>
        </Cell>
        <Cell>
          <Isolated>{letter.issuedAt.gregorian}</Isolated>
        </Cell>
        <Cell>
          <Isolated>{letter.locale}</Isolated>
        </Cell>
        <Cell>{letter.supersededById === undefined ? DASH : dayOf(letter.supersededAt)}</Cell>
        <Cell>
          <a href={`/letters/issued/${letter.issuedLetterId}?lang=${language}`} className={LINK}>
            {t('admin.letters.openPrint')}
          </a>
        </Cell>
      </Row>
    ))}
  </Rows>
);

const WaitingRows = ({
  t,
  language,
  names,
  requests,
}: LetterProps & { readonly requests: readonly LetterRequestView[] }): ReactNode => (
  <div className="flex flex-col gap-2">
    <h3 className="text-sm font-semibold">{t('admin.letters.profileWaiting')}</h3>
    <ul className="flex flex-col gap-1">
      {requests.map((request) => (
        <li key={request.letterRequestId} className="flex flex-wrap items-center gap-3 text-sm">
          <span>{names.get(request.letterTemplateId) ?? DASH}</span>
          <span className="text-muted-foreground">
            <Isolated>{dayOf(request.requestedAt)}</Isolated>
          </span>
          <a href={`/letters?lang=${language}#requests`} className={LINK}>
            {t('admin.letters.goToRequest')}
          </a>
        </li>
      ))}
    </ul>
  </div>
);

export const LettersSection = ({
  t,
  language = 'en',
  record,
}: SectionProps & { readonly language?: Language; readonly record: EmployeeRecord }): ReactNode => {
  const letters = record.letters;
  const waiting = (record.letterRequests ?? []).filter(isWaiting);

  if (letters === undefined) return <Withheld t={t} title={t('admin.record.letters')} />;
  if (letters.length === 0 && waiting.length === 0) {
    return <NothingToShow t={t} title={t('admin.record.letters')} />;
  }
  const names = nameMap(record, language);

  return (
    <RecordSection title={t('admin.record.letters')}>
      {waiting.length > 0 ? (
        <WaitingRows t={t} language={language} names={names} requests={waiting} />
      ) : null}
      {letters.length > 0 ? (
        <IssuedRows t={t} language={language} names={names} letters={letters} />
      ) : null}
    </RecordSection>
  );
};
