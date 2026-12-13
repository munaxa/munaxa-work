import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type {
  LetterRequestView,
  LetterTemplateVersionView,
  LetterTemplateView,
} from '@work/letters/contracts';

import { InlineAction } from '../shell/form-kit';
import type { Language, Translate } from '../shell/locale';
import { decideLetter, issueLetter, moveLetterVersion } from './letter-actions';
import { textIn } from './locale';

/**
 * The letters HR has set up, and the requests waiting on HR, each with the one button it needs
 * (owner, 9 Dec 2026). Statuses use the Letters module's own words (`lt`); everything HR clicks
 * uses the portal's (`t`).
 */

export interface ManageProps {
  readonly t: Translate;
  readonly lt: Translate;
  readonly language: Language;
  readonly back: string;
}

/** The text in use: the published one, else the newest draft. */
const currentOf = (
  versions: readonly LetterTemplateVersionView[],
): LetterTemplateVersionView | undefined =>
  versions.find((version) => version.status === 'published') ??
  [...versions].reverse().find((version) => version.status === 'draft');

const VersionButton = ({
  t,
  back,
  version,
}: Omit<ManageProps, 'lt' | 'language'> & {
  readonly version: LetterTemplateVersionView;
}): ReactNode => {
  if (version.status === 'retired') return null;
  const publish = version.status === 'draft';
  return (
    <InlineAction
      action={moveLetterVersion}
      back={back}
      fields={{
        versionId: version.letterTemplateVersionId,
        expectedVersion: String(version.version),
        status: publish ? 'published' : 'retired',
      }}
      label={publish ? t('admin.letters.publish') : t('admin.letters.retire')}
      variant={publish ? 'default' : 'outline'}
    />
  );
};

const TypeRow = ({
  t,
  lt,
  language,
  back,
  template,
  current,
  canManage,
}: ManageProps & {
  readonly template: LetterTemplateView;
  readonly current: LetterTemplateVersionView | undefined;
  readonly canManage: boolean;
}): ReactNode => (
  <tr className="border-t">
    <td className="py-2">{textIn(template.name, language)}</td>
    <td>{template.employeeRequestable ? '✓' : '—'}</td>
    <td>{template.requiresApproval ? '✓' : '—'}</td>
    <td>{current === undefined ? '—' : lt(`letters.templateStatus.${current.status}`)}</td>
    <td className="text-end">
      {canManage && current !== undefined ? (
        <VersionButton t={t} back={back} version={current} />
      ) : null}
    </td>
  </tr>
);

export const LetterTypesCard = ({
  t,
  lt,
  language,
  back,
  templates,
  versionsByTemplate,
  canManage,
}: ManageProps & {
  readonly templates: readonly LetterTemplateView[];
  readonly versionsByTemplate: ReadonlyMap<string, readonly LetterTemplateVersionView[]>;
  readonly canManage: boolean;
}): ReactNode => (
  <Card className="flex flex-col gap-3 p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-lg font-medium">{t('admin.letters.typesTitle')}</h2>
      {canManage ? (
        <a
          className="rounded-md bg-primary px-3 py-1.5 text-sm text-primary-foreground"
          href={`/letters/new?lang=${language}`}
        >
          {t('admin.letters.new')}
        </a>
      ) : null}
    </div>
    {templates.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t('admin.letters.noTypes')}</p>
    ) : (
      <table className="w-full text-start text-sm">
        <thead className="text-muted-foreground">
          <tr>
            <th className="text-start">{t('admin.letters.column.letter')}</th>
            <th className="text-start">{t('admin.letters.column.employeesAsk')}</th>
            <th className="text-start">{t('admin.letters.column.approval')}</th>
            <th className="text-start">{t('admin.letters.column.status')}</th>
            <th className="text-start" />
          </tr>
        </thead>
        <tbody>
          {templates.map((template) => (
            <TypeRow
              key={template.letterTemplateId}
              t={t}
              lt={lt}
              language={language}
              back={back}
              template={template}
              current={currentOf(versionsByTemplate.get(template.letterTemplateId) ?? [])}
              canManage={canManage}
            />
          ))}
        </tbody>
      </table>
    )}
  </Card>
);

export const RequestButtons = ({
  t,
  back,
  request,
  canApprove,
  canIssue,
}: Omit<ManageProps, 'lt' | 'language'> & {
  readonly request: LetterRequestView;
  readonly canApprove: boolean;
  readonly canIssue: boolean;
}): ReactNode => {
  const fields = { requestId: request.letterRequestId };
  if (request.status === 'pending_approval' && canApprove) {
    return (
      <span className="flex justify-end gap-2">
        <InlineAction
          action={decideLetter}
          back={back}
          fields={{ ...fields, decision: 'approved' }}
          label={t('admin.letters.approve')}
          variant="default"
        />
        <InlineAction
          action={decideLetter}
          back={back}
          fields={{ ...fields, decision: 'rejected' }}
          label={t('admin.letters.reject')}
        />
      </span>
    );
  }
  const issuable = ['requested', 'approved', 'failed'].includes(request.status);
  return issuable && canIssue ? (
    <InlineAction
      action={issueLetter}
      back={back}
      fields={fields}
      label={t('admin.letters.issue')}
      variant="default"
    />
  ) : null;
};

export const LetterRequestsCard = ({
  t,
  lt,
  language,
  back,
  requests,
  templates,
  names,
  canApprove,
  canIssue,
}: ManageProps & {
  readonly requests: readonly LetterRequestView[];
  readonly templates: readonly LetterTemplateView[];
  readonly names: ReadonlyMap<string, string>;
  readonly canApprove: boolean;
  readonly canIssue: boolean;
}): ReactNode => {
  const letterName = new Map(
    templates.map((template) => [template.letterTemplateId, textIn(template.name, language)]),
  );
  return (
    <Card className="flex flex-col gap-3 p-6">
      <h2 className="text-lg font-medium">{t('admin.letters.requestsTitle')}</h2>
      {requests.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('admin.letters.noRequests')}</p>
      ) : (
        <table className="w-full text-start text-sm">
          <thead className="text-muted-foreground">
            <tr>
              <th className="text-start">{t('admin.letters.column.employee')}</th>
              <th className="text-start">{t('admin.letters.column.letter')}</th>
              <th className="text-start">{t('admin.letters.column.purpose')}</th>
              <th className="text-start">{t('admin.letters.column.status')}</th>
              <th className="text-start" />
            </tr>
          </thead>
          <tbody>
            {requests.map((request) => (
              <tr key={request.letterRequestId} className="border-t">
                <td className="py-2">{names.get(request.employmentId) ?? '—'}</td>
                <td>{letterName.get(request.letterTemplateId) ?? '—'}</td>
                <td>{request.purpose ?? '—'}</td>
                <td>{lt(`letters.status.${request.status}`)}</td>
                <td className="text-end">
                  <RequestButtons
                    t={t}
                    back={back}
                    request={request}
                    canApprove={canApprove}
                    canIssue={canIssue}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
};
