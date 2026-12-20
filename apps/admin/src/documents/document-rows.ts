import type { DocumentTypeView, DocumentView } from '@work/documents/contracts';

import { textIn, type Language } from './locale';

/**
 * The documents table and its figures (owner, 20 Dec 2026, approved mockup): one row a document
 * with its title in both languages, who it belongs to by name, its kind, when it expires and one
 * plain status. Built on the server, then filtered in the browser without reloading the page.
 */

export type Translate = (key: string) => string;

export type RowStatus = 'check' | 'rejected' | 'expired' | 'soon' | 'valid' | 'none';

export interface DocumentRow {
  readonly id: string;
  readonly title: string;
  readonly otherTitle: string;
  readonly belongsTo: string;
  readonly owner: 'company' | 'employee';
  readonly kindId: string;
  readonly kind: string;
  /** `dd/mm/yyyy`, or a dash. */
  readonly expires: string;
  readonly status: RowStatus;
  readonly statusText: string;
  /** Whether a file was stored, so Open can be offered. */
  readonly hasFile: boolean;
}

const DAY = 86_400_000;

const shown = (iso: string | undefined): string => {
  if (iso === undefined) return '—';
  const [year = '', month = '', day = ''] = iso.slice(0, 10).split('-');
  return `${day}/${month}/${year}`;
};

const daysUntil = (iso: string | undefined, today: string): number | undefined =>
  iso === undefined
    ? undefined
    : Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(today)) / DAY);

export const statusOf = (document: DocumentView): RowStatus => {
  if (document.verificationState === 'pending_verification') return 'check';
  if (document.verificationState === 'rejected') return 'rejected';
  switch (document.expiryState) {
    case 'expired':
      return 'expired';
    case 'expiring_soon':
      return 'soon';
    case 'valid':
      return 'valid';
    default:
      return 'none';
  }
};

const statusText = (t: Translate, document: DocumentView, today: string): string => {
  const status = statusOf(document);
  if (status !== 'soon') return t(`admin.documentsPage.status.${status}`);
  const days = daysUntil(document.expiryDate?.gregorian, today) ?? 0;
  return t('admin.documentsPage.status.inDays').replace('{days}', String(Math.max(0, days)));
};

export const rowsOf = ({
  t,
  language,
  documents,
  types,
  owners,
  today,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly documents: readonly DocumentView[];
  readonly types: readonly DocumentTypeView[];
  /** Names by owner id: legal entities and jobs. */
  readonly owners: ReadonlyMap<string, string>;
  readonly today: string;
}): readonly DocumentRow[] => {
  const kinds = new Map(types.map((type) => [type.documentTypeId, textIn(type.name, language)]));
  return documents.map((document) => {
    const company = document.ownerType === 'legal_entity';
    return {
      id: document.documentId,
      title: textIn(document.title, language),
      otherTitle: language === 'ar' ? document.title.en : document.title.ar,
      belongsTo:
        owners.get(document.ownerId) ??
        t(company ? 'admin.documentsPage.company' : 'admin.documentsPage.employee'),
      owner: company ? 'company' : 'employee',
      kindId: document.documentTypeId,
      kind: kinds.get(document.documentTypeId) ?? '—',
      expires: shown(document.expiryDate?.gregorian),
      status: statusOf(document),
      statusText: statusText(t, document, today),
      hasFile: document.currentVersionId !== undefined,
    };
  });
};

/** The figures above the table. */
export const figuresOf = (
  documents: readonly DocumentView[],
  today: string,
): {
  readonly within30: readonly DocumentView[];
  readonly all: number;
  readonly check: number;
  readonly expired: number;
  readonly company: number;
} => {
  const within30 = documents
    .filter((document) => {
      const days = daysUntil(document.expiryDate?.gregorian, today);
      return days !== undefined && days >= 0 && days <= 30;
    })
    .sort((a, b) => (a.expiryDate?.gregorian ?? '').localeCompare(b.expiryDate?.gregorian ?? ''));
  return {
    within30,
    all: documents.length,
    check: documents.filter((document) => statusOf(document) === 'check').length,
    expired: documents.filter((document) => document.expiryState === 'expired').length,
    company: documents.filter((document) => document.ownerType === 'legal_entity').length,
  };
};
