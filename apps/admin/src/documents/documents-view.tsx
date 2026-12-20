import type { ReactNode } from 'react';

import { StatBoard, type StatFigure } from '../shell/stat-board';
import type { Language, Translate } from '../shell/locale';
import { textIn } from './locale';
import type { DocumentsForDisplay } from './api';
import { RowActions } from './document-panels';
import { figuresOf, rowsOf, type RowStatus } from './document-rows';
import { DocumentsBrowser, type DocumentsTab, type TableWords } from './documents-table';
import { AuditSection, VersionsSection, type Translate as DocumentsTranslate } from './sections';

/**
 * Company › Documents (owner, 20 Dec 2026, approved mockup): the big "Expiring in the next 30
 * days" card and four rectangles, then the tabs, search, filters and one table. The kinds of
 * document are Settings › Document kinds; the old reconciliation findings list is gone.
 */

const STATUSES: readonly RowStatus[] = ['check', 'soon', 'expired', 'valid', 'none', 'rejected'];
const COLUMNS = ['title', 'belongsTo', 'kind', 'expires', 'status'] as const;

const wordsOf = (t: Translate): TableWords => ({
  tabs: {
    all: t('admin.documentsPage.tab.all'),
    expiring: t('admin.documentsPage.tab.expiring'),
    check: t('admin.documentsPage.tab.check'),
    history: t('admin.documentsPage.tab.history'),
  },
  search: t('admin.documentsPage.search'),
  kind: t('admin.documents.field.type'),
  anyKind: t('admin.documentsPage.anyKind'),
  owner: t('admin.documents.field.owner'),
  anyOwner: t('admin.documentsPage.anyOwner'),
  company: t('admin.documentsPage.company'),
  employee: t('admin.documentsPage.employee'),
  status: t('admin.documentsPage.statusLabel'),
  anyStatus: t('admin.documentsPage.anyStatus'),
  statuses: Object.fromEntries(
    STATUSES.map((status) => [
      status,
      t(`admin.documentsPage.status.${status === 'soon' ? 'soonFilter' : status}`),
    ]),
  ) as Record<RowStatus, string>,
  columns: [...COLUMNS.map((column) => t(`admin.documentsPage.column.${column}`)), ''],
  empty: t('admin.documentsPage.empty'),
});

const rectanglesOf = (
  t: Translate,
  figures: ReturnType<typeof figuresOf>,
  href: (tab: string) => string,
): readonly StatFigure[] => [
  { key: 'all', label: t('admin.documentsPage.tab.all'), value: figures.all, href: href('all') },
  {
    key: 'check',
    label: t('admin.documentsPage.waiting'),
    value: figures.check,
    href: href('check'),
  },
  {
    key: 'expired',
    label: t('admin.documentsPage.expired'),
    value: figures.expired,
    href: href('expiring'),
  },
  { key: 'company', label: t('admin.documentsPage.companyDocuments'), value: figures.company },
];

const Figures = ({
  t,
  language,
  data,
  today,
  owners,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly data: DocumentsForDisplay;
  readonly today: string;
  readonly owners: ReadonlyMap<string, string>;
}): ReactNode => {
  const figures = figuresOf(data.documents, today);
  const first = figures.within30[0];
  const href = (tab: string): string => `/documents?tab=${tab}&lang=${language}`;
  return (
    <StatBoard
      lead={{
        key: 'expiring',
        label: t('admin.documentsPage.within30'),
        value: figures.within30.length,
        ...(first === undefined
          ? {}
          : {
              hint: t('admin.documentsPage.soonest')
                .replace('{title}', textIn(first.title, language))
                .replace('{owner}', owners.get(first.ownerId) ?? '')
                .replace('{date}', first.expiryDate?.gregorian ?? ''),
            }),
        href: href('expiring'),
        action: { label: t('admin.documentsPage.review'), href: href('expiring') },
      }}
      figures={rectanglesOf(t, figures, href)}
    />
  );
};

const History = ({
  data,
  ...props
}: {
  readonly t: DocumentsTranslate;
  readonly language: Language;
  readonly data: DocumentsForDisplay;
}): ReactNode => (
  <div className="flex flex-col gap-6">
    <VersionsSection {...props} versions={data.versions} verifications={data.verifications} />
    <AuditSection {...props} trail={data.trail} withheld={data.trailWithheld} />
  </div>
);

const TABS: readonly DocumentsTab[] = ['all', 'expiring', 'check', 'history'];

export const DocumentsView = ({
  t,
  documentsT,
  language,
  back,
  data,
  owners,
  today,
  tab,
  rights,
}: {
  readonly t: Translate;
  readonly documentsT: DocumentsTranslate;
  readonly language: Language;
  readonly back: string;
  readonly data: DocumentsForDisplay;
  readonly owners: ReadonlyMap<string, string>;
  readonly today: string;
  readonly tab: string | undefined;
  readonly rights: { readonly manage: boolean; readonly verify: boolean };
}): ReactNode => {
  const rows = rowsOf({ t, language, documents: data.documents, types: data.types, owners, today });
  const actions = Object.fromEntries(
    data.documents.map((document) => [
      document.documentId,
      <RowActions
        key={document.documentId}
        {...{ t, language, back, document }}
        canManage={rights.manage}
        canVerify={rights.verify}
      />,
    ]),
  );
  const props = { t: documentsT, language };
  return (
    <>
      <Figures {...{ t, language, data, today, owners }} />
      {data.unavailable ? (
        <p className="text-sm text-muted-foreground">{documentsT('documents.notice.error')}</p>
      ) : (
        <DocumentsBrowser
          words={wordsOf(t)}
          rows={rows}
          kinds={data.types.map((type) => ({
            value: type.documentTypeId,
            label: textIn(type.name, language),
          }))}
          actions={actions}
          first={TABS.find((one) => one === tab) ?? 'all'}
          history={<History {...props} data={data} />}
        />
      )}
    </>
  );
};
