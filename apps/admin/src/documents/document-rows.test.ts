import { describe, expect, it } from 'vitest';
import type { DocumentTypeView, DocumentView } from '@work/documents/contracts';

import { translator } from '../shell/locale';
import { figuresOf, rowsOf } from './document-rows';

/** Company › Documents table (owner, 20 Dec 2026): names not ids, one plain status. */

const doc = (over: Partial<DocumentView>): DocumentView =>
  ({
    documentId: '01920000-0000-7000-8000-0000000d0001',
    documentTypeId: 'type-permit',
    ownerType: 'employment',
    ownerId: 'job-1',
    title: { en: 'Work permit 2026', ar: 'تصريح عمل 2026' },
    status: 'active',
    confidentiality: 'normal',
    expiryState: 'valid',
    expiryOwnedByPeople: false,
    verificationState: 'unverified',
    versionCount: 1,
    currentVersionId: 'v1',
    source: 'direct',
    legalHold: false,
    version: 1,
    ...over,
  });

const TYPES = [
  { documentTypeId: 'type-permit', name: { en: 'Work permit', ar: 'تصريح عمل' } },
] as unknown as DocumentTypeView[];

describe('the documents table', () => {
  it('shows who it belongs to by name, the kind, the date and how soon it expires', () => {
    const [row] = rowsOf({
      t: translator('en'),
      language: 'en',
      documents: [
        doc({ expiryState: 'expiring_soon', expiryDate: { gregorian: '2026-12-24', hijri: '' } }),
      ],
      types: TYPES,
      owners: new Map([['job-1', 'Yazan Qudah · EMP-2021-000004']]),
      today: '2026-12-20',
    });
    expect(row).toMatchObject({
      belongsTo: 'Yazan Qudah · EMP-2021-000004',
      kind: 'Work permit',
      expires: '24/12/2026',
      status: 'soon',
      statusText: 'Expires in 4 days',
      otherTitle: 'تصريح عمل 2026',
    });
  });

  it('counts what expires in 30 days, what waits for a check, what expired and the company’s', () => {
    const figures = figuresOf(
      [
        doc({ expiryDate: { gregorian: '2027-01-10', hijri: '' } }),
        doc({ expiryDate: { gregorian: '2027-03-01', hijri: '' }, ownerType: 'legal_entity' }),
        doc({ verificationState: 'pending_verification' }),
        doc({ expiryState: 'expired', expiryDate: { gregorian: '2026-12-15', hijri: '' } }),
      ],
      '2026-12-20',
    );
    expect(figures).toMatchObject({ all: 4, check: 1, expired: 1, company: 1 });
    expect(figures.within30).toHaveLength(1);
  });
});
