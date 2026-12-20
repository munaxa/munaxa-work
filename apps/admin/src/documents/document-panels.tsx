import type { ReactNode } from 'react';
import { Button } from '@munaxa/ui';
import type { DocumentView } from '@work/documents/contracts';

import { TextAreaInput } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { PanelCancel, SidePanel } from '../shell/side-panel';
import { checkDocument, uploadNewVersion } from './document-actions';
import { ACCEPTED_TYPES } from './document-upload';
import { textIn } from './locale';

/**
 * Each row's actions on Company › Documents (owner, 20 Dec 2026, approved mockup): Open the file,
 * add a New version, and Check a document waiting to be checked, each in a side panel.
 */

interface Props {
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly document: DocumentView;
}

const LINK = 'text-sm font-semibold text-primary hover:underline';

const NewVersion = ({ t, language, back, document }: Props): ReactNode => (
  <SidePanel
    label={t('admin.documentsPage.newVersion')}
    title={`${t('admin.documentsPage.newVersion')}: ${textIn(document.title, language)}`}
    variant="ghost"
    closeLabel={t('admin.confirmDelete.cancel')}
  >
    <form action={uploadNewVersion} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <input type="hidden" name="documentId" value={document.documentId} />
      <p className="text-sm text-muted-foreground">{t('admin.documentsPage.newVersionLead')}</p>
      <input
        type="file"
        name="file"
        accept={ACCEPTED_TYPES.join(',')}
        required
        aria-label={t('admin.documents.field.file')}
        className="rounded-xl border-2 border-dashed border-border p-6 text-sm"
      />
      <p className="text-xs text-muted-foreground">{t('admin.documents.field.fileHint')}</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm">
          {t('admin.documents.uploadSubmit')}
        </Button>
        <PanelCancel label={t('admin.confirmDelete.cancel')} />
      </div>
    </form>
  </SidePanel>
);

const Check = ({ t, language, back, document }: Props): ReactNode =>
  document.currentVersionId === undefined ? null : (
    <SidePanel
      label={t('admin.documentsPage.check')}
      title={`${t('admin.documentsPage.check')}: ${textIn(document.title, language)}`}
      variant="ghost"
      closeLabel={t('admin.confirmDelete.cancel')}
    >
      <form action={checkDocument} className="flex flex-col gap-4">
        <input type="hidden" name="back" value={back} />
        <input type="hidden" name="documentId" value={document.documentId} />
        <input type="hidden" name="documentVersionId" value={document.currentVersionId} />
        <a
          className={LINK}
          href={`/documents/${document.documentId}/file`}
          target="_blank"
          rel="noreferrer"
        >
          {t('admin.documentsPage.openFile')}
        </a>
        <TextAreaInput
          name="reason"
          label={t('admin.documentsPage.reason')}
          hint={t('admin.documentsPage.reasonHint')}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" name="decision" value="verified" size="sm">
            {t('admin.documentsPage.verified')}
          </Button>
          <Button type="submit" name="decision" value="rejected" size="sm" variant="destructive">
            {t('admin.documentsPage.rejected')}
          </Button>
          <PanelCancel label={t('admin.confirmDelete.cancel')} />
        </div>
      </form>
    </SidePanel>
  );

export const RowActions = ({
  canManage,
  canVerify,
  ...props
}: Props & { readonly canManage: boolean; readonly canVerify: boolean }): ReactNode => (
  <span className="flex flex-wrap items-center gap-1 whitespace-nowrap">
    {canVerify && props.document.verificationState === 'pending_verification' ? (
      <Check {...props} />
    ) : null}
    {props.document.currentVersionId === undefined ? null : (
      <a
        className={`${LINK} px-2`}
        href={`/documents/${props.document.documentId}/file`}
        target="_blank"
        rel="noreferrer"
      >
        {props.t('admin.documentsPage.open')}
      </a>
    )}
    {canManage ? <NewVersion {...props} /> : null}
  </span>
);
