import type { ReactNode } from 'react';
import type { LegalEntityView } from '@work/organization/contracts';

import { loadDocuments } from '../../documents/api';
import { directionOf, translator as documentsTranslator } from '../../documents/locale';
import { AddDocumentTypeCard, UploadDocumentCard } from '../../documents/manage';
import {
  AuditSection,
  ExpiringSection,
  FindingsSection,
  RegisterSection,
  TypesSection,
  VerificationQueueSection,
  VersionsSection,
} from '../../documents/sections';
import { apiRead } from '../../shell/api-request';
import { employmentChoices } from '../../shell/choices';
import { FlashBanner, type Choice } from '../../shell/form-kit';
import type { Language } from '../../shell/locale';
import { pageContext, type SearchParameters } from '../../shell/page-context';
import { holds } from '../../shell/session-profile';

/**
 * The company and employee documents screen.
 *
 * HR adds kinds of document and files a document with its file for the company or an employee
 * (owner, 9 Dec 2026); the register below is what the Documents API answers. Every rule (who may
 * see a confidential document, expiry, verification) stays in the API. **`?lang=ar`** switches
 * language *and* direction together.
 */

/** The company's legal entities as owners, then its people. */
const ownerChoices = async (
  language: Language,
): Promise<{ readonly companies: Choice[]; readonly employees: Choice[] }> => {
  const [entities, jobs] = await Promise.all([
    apiRead<readonly LegalEntityView[]>('/organization/legal-entities'),
    employmentChoices(language),
  ]);
  return {
    companies: (entities ?? []).map((entity) => ({
      value: `company:${entity.id}`,
      label: entity.registeredName[language] ?? entity.registeredName['en'] ?? entity.id,
    })),
    employees: jobs.map((job) => ({ value: `employee:${job.value}`, label: job.label })),
  };
};

export default async function DocumentsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> {
  const context = await pageContext('/documents', searchParams);
  const { language, profile, back } = context;
  const t = documentsTranslator(language);
  const canManage = holds(profile, 'document.manage');
  const [documents, owners] = await Promise.all([
    loadDocuments(),
    canManage ? ownerChoices(language) : Promise.resolve({ companies: [], employees: [] }),
  ]);
  const props = { t, language };
  const forms = { t: context.t, language, back };

  return (
    <div dir={directionOf(language)} className="flex flex-col gap-6 p-8">
      <h1 className="text-2xl font-medium">{t('documents.label.documents')}</h1>
      <FlashBanner flash={context.flash} language={language} />

      {canManage ? <UploadDocumentCard {...forms} types={documents.types} {...owners} /> : null}
      {holds(profile, 'document.type.manage') ? <AddDocumentTypeCard {...forms} /> : null}
      <TypesSection {...props} types={documents.types} />
      <RegisterSection
        {...props}
        documents={documents.documents}
        total={documents.total}
        unavailable={documents.unavailable}
      />
      <ExpiringSection {...props} expiring={documents.expiring} />
      <VerificationQueueSection {...props} awaiting={documents.awaitingVerification} />
      <VersionsSection
        {...props}
        versions={documents.versions}
        verifications={documents.verifications}
      />
      <AuditSection {...props} trail={documents.trail} withheld={documents.trailWithheld} />
      <FindingsSection {...props} findings={documents.findings} />
    </div>
  );
}
