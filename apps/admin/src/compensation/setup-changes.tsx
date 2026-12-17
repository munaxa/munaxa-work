import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type {
  CompensationComponentView,
  CompensationPlanView,
  CompensationSetupChangeView,
} from '@work/compensation/contracts';

import { treatmentWords } from './configuration';
import { textIn, type Language } from './locale';
import type { Translate } from './sections';

/**
 * Settings > Pay > History: each change to a pay item or pay plan, with what it was before
 * (owner, 17 Dec 2026, review L-1). Only the fields that changed are listed.
 */

type Values = Readonly<Record<string, unknown>>;

const valueText = (admin: Translate, language: Language, field: string, value: unknown): string => {
  if (field === 'name' && typeof value === 'object' && value !== null) {
    return textIn(value as { readonly en: string; readonly ar: string }, language);
  }
  if (field === 'payrollTreatmentCode' && typeof value === 'string') {
    return treatmentWords(admin, value);
  }
  if (typeof value === 'boolean')
    return admin(value ? 'admin.paySetupChanges.yes' : 'admin.paySetupChanges.no');
  return typeof value === 'string' ? value : '—';
};

const changeLines = (
  admin: Translate,
  language: Language,
  previous: Values,
  next: Values,
): string[] =>
  Object.keys(next).map(
    (field) =>
      `${admin(`admin.paySetupChanges.field.${field}`)}: ${valueText(admin, language, field, previous[field])} → ${valueText(admin, language, field, next[field])}`,
  );

export const SetupChangesSection = ({
  admin,
  language,
  changes,
  components,
  plans,
  actors,
}: {
  readonly admin: Translate;
  readonly language: Language;
  readonly changes: readonly CompensationSetupChangeView[];
  readonly components: readonly CompensationComponentView[];
  readonly plans: readonly CompensationPlanView[];
  /** `user:<id>` to the person's name. */
  readonly actors: ReadonlyMap<string, string>;
}): ReactNode => {
  const names = new Map<string, string>([
    ...components.map((one) => [one.componentId, textIn(one.name, language)] as const),
    ...plans.map((one) => [one.compensationPlanId, textIn(one.name, language)] as const),
  ]);
  return (
    <Card className="flex flex-col gap-3 p-6">
      <h2 className="text-lg font-medium">{admin('admin.paySetupChanges.title')}</h2>
      {changes.length === 0 ? (
        <p className="text-sm text-muted-foreground">{admin('admin.paySetupChanges.empty')}</p>
      ) : (
        <table className="w-full text-start text-sm">
          <thead className="opacity-70">
            <tr>
              <th className="text-start">{admin('admin.paySetupChanges.when')}</th>
              <th className="text-start">{admin('admin.paySetupChanges.who')}</th>
              <th className="text-start">{admin('admin.paySetupChanges.what')}</th>
              <th className="text-start">{admin('admin.paySetupChanges.change')}</th>
            </tr>
          </thead>
          <tbody>
            {changes.map((change) => (
              <tr key={`${change.subjectId}-${change.changedAt}`}>
                <td className="whitespace-nowrap">
                  <bdi>{change.changedAt.slice(0, 16).replace('T', ' ')}</bdi>
                </td>
                <td>{actors.get(change.changedBy) ?? change.changedBy}</td>
                <td>
                  {names.get(change.subjectId) ??
                    admin(`admin.paySetupChanges.kind.${change.subjectKind}`)}
                </td>
                <td>
                  {changeLines(admin, language, change.previous, change.next).map((line) => (
                    <div key={line}>{line}</div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
};
