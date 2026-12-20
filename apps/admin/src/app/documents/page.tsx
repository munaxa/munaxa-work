import type { ReactNode } from 'react';
import type { LegalEntityView } from '@work/organization/contracts';

import { loadDocuments } from '../../documents/api';
import { directionOf, translator as documentsTranslator } from '../../documents/locale';
import { AddDocumentTypeCard, UploadDocumentCard } from '../../documents/manage';
import { TypesSection } from '../../documents/sections';
import { DocumentsView } from '../../documents/documents-view';
import { SidePanel } from '../../shell/side-panel';
import { PageHeading } from '../../shell/page-parts';
import { todayIn } from '../../leave/exact';
import { apiRead } from '../../shell/api-request';
import { employmentChoices } from '../../shell/choices';
import { FlashBanner, type Choice } from '../../shell/form-kit';
import type { Language, Translate } from '../../shell/locale';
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

/** Names by owner id, for "Belongs to": the company's legal entities and its people. */
const namesOf = (owners: {
  readonly companies: readonly Choice[];
  readonly employees: readonly Choice[];
}): ReadonlyMap<string, string> =>
  new Map(
    [...owners.companies, ...owners.employees].map((choice) => [
      choice.value.slice(choice.value.indexOf(':') + 1),
      choice.label,
    ]),
  );

const BUTTON =
  'inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-semibold hover:bg-muted';

/** "Document kinds ⚙" (Settings) and "+ Upload a document" beside the heading. */
const HeadButtons = ({
  t,
  language,
  kindsLink,
  upload,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly kindsLink: boolean;
  readonly upload: ReactNode;
}): ReactNode => (
  <>
    {kindsLink ? (
      <a className={BUTTON} href={`/documents?view=kinds&lang=${language}`}>
        {t('admin.nav.documentKinds')} <span aria-hidden="true">⚙</span>
      </a>
    ) : null}
    {upload === null ? null : (
      <SidePanel
        label={`+ ${t('admin.documents.upload')}`}
        title={t('admin.documents.upload')}
        variant="default"
        closeLabel={t('admin.confirmDelete.cancel')}
      >
        {upload}
      </SidePanel>
    )}
  </>
);

export default async function DocumentsPage({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> {
  const context = await pageContext('/documents', searchParams);
  const { language, profile, back, parameter } = context;
  const t = documentsTranslator(language);
  const canManage = holds(profile, 'document.manage');
  const canKinds = holds(profile, 'document.type.manage');
  const kinds = parameter('view') === 'kinds';
  const [documents, owners] = await Promise.all([loadDocuments(), ownerChoices(language)]);
  const forms = { t: context.t, language, back };

  return (
    <div
      dir={directionOf(language)}
      className="mx-auto flex w-full max-w-[96rem] flex-col gap-6 p-6 md:p-8"
    >
      <PageHeading
        icon={kinds ? 'layers' : 'fileUser'}
        title={kinds ? context.t('admin.nav.documentKinds') : t('documents.label.documents')}
        actions={
          <HeadButtons
            {...forms}
            kindsLink={canKinds && !kinds}
            upload={
              canManage && !kinds ? (
                <UploadDocumentCard {...forms} types={documents.types} {...owners} />
              ) : null
            }
          />
        }
      />
      <FlashBanner flash={context.flash} language={language} />
      {kinds ? (
        <>
          {canKinds ? <AddDocumentTypeCard {...forms} /> : null}
          <TypesSection t={t} language={language} types={documents.types} />
        </>
      ) : (
        <DocumentsView
          {...forms}
          documentsT={t}
          data={documents}
          owners={namesOf(owners)}
          today={todayIn(new Date())}
          tab={parameter('tab')}
          rights={{ manage: canManage, verify: holds(profile, 'document.verify') }}
        />
      )}
    </div>
  );
}
