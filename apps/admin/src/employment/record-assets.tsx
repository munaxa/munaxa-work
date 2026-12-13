import type { ReactNode } from 'react';
import type { CustodyView } from '@work/assets/contracts';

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
import type { EmployeeRecord } from './record-api';

/**
 * The person's custody on their page (owner, 13 Dec 2026): what they hold now, each with a link to
 * the item where HR takes it back, and what they held before.
 */

const LINK = 'text-sm font-medium text-primary underline-offset-2 hover:underline';

type CustodyProps = SectionProps & {
  readonly language: Language;
  readonly tags: ReadonlyMap<string, string>;
  readonly rows: readonly CustodyView[];
};

const HeldNow = ({ t, language, tags, rows }: CustodyProps): ReactNode => (
  <div className="flex flex-col gap-2">
    <h3 className="text-sm font-semibold">{t('admin.assets.profile.now')}</h3>
    <Rows
      headings={[
        t('admin.assets.column.tag'),
        t('admin.assets.field.issuedOn'),
        t('admin.assets.profile.days'),
        '',
      ]}
    >
      {rows.map((custody) => (
        <Row key={custody.assetCustodyId}>
          <Cell>{tags.get(custody.assetId) ?? DASH}</Cell>
          <Cell>
            <Isolated>{custody.issuedOn}</Isolated>
          </Cell>
          <Cell>{custody.daysOutstanding === undefined ? DASH : custody.daysOutstanding}</Cell>
          <Cell>
            <a href={`/assets/${custody.assetId}?lang=${language}`} className={LINK}>
              {t('admin.assets.profile.takeBack')}
            </a>
          </Cell>
        </Row>
      ))}
    </Rows>
  </div>
);

const HeldBefore = ({ t, language, tags, rows }: CustodyProps): ReactNode => (
  <div className="flex flex-col gap-2">
    <h3 className="text-sm font-semibold">{t('admin.assets.profile.before')}</h3>
    <Rows
      headings={[
        t('admin.assets.column.tag'),
        t('admin.assets.field.issuedOn'),
        t('admin.assets.field.returnedOn'),
        '',
      ]}
    >
      {rows.map((custody) => (
        <Row key={custody.assetCustodyId}>
          <Cell>{tags.get(custody.assetId) ?? DASH}</Cell>
          <Cell>
            <Isolated>{custody.issuedOn}</Isolated>
          </Cell>
          <Cell>
            <Isolated>{custody.returnedOn ?? DASH}</Isolated>
          </Cell>
          <Cell>
            <a href={`/assets/${custody.assetId}?lang=${language}`} className={LINK}>
              {t('admin.assets.open')}
            </a>
          </Cell>
        </Row>
      ))}
    </Rows>
  </div>
);

export const CustodySection = ({
  t,
  language = 'en',
  record,
}: SectionProps & { readonly language?: Language; readonly record: EmployeeRecord }): ReactNode => {
  const custody = record.custody;
  const title = t('admin.assets.profile.title');

  if (custody === undefined) return <Withheld t={t} title={title} />;
  if (custody.items.length === 0) return <NothingToShow t={t} title={title} />;
  const tags = record.custodyTags ?? new Map<string, string>();
  const now = custody.items.filter((one) => one.returnedOn === undefined);
  const before = custody.items.filter((one) => one.returnedOn !== undefined);

  return (
    <RecordSection title={title}>
      {now.length > 0 ? <HeldNow t={t} language={language} tags={tags} rows={now} /> : null}
      {before.length > 0 ? (
        <HeldBefore t={t} language={language} tags={tags} rows={before} />
      ) : null}
    </RecordSection>
  );
};
