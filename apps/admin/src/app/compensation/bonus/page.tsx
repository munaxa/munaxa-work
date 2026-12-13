import { randomUUID } from 'node:crypto';
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Card } from '@munaxa/ui';
import type { CompensationComponentView } from '@work/compensation/contracts';

import {
  bonusComponents,
  bonusRequestOf,
  previewBonus,
  problemOf,
  type BonusRequest,
} from '../../../compensation/bonus';
import { BonusForm, BonusPreviewView } from '../../../compensation/bonus-views';
import { companyToday } from '../../../reports/dates';
import { listOf, nameIn } from '../../../reports/sources';
import { apiRead } from '../../../shell/api-request';
import { employmentChoices, unitChoices } from '../../../shell/choices';
import { FlashBanner } from '../../../shell/form-kit';
import { readFlash } from '../../../shell/form-result';
import { directionOf, type Language, type Translate } from '../../../shell/locale';
import { pageContext, type SearchParameters } from '../../../shell/page-context';
import { holds } from '../../../shell/session-profile';

export const metadata: Metadata = { title: 'Add a bonus' };

interface PageProps {
  readonly searchParams: Promise<SearchParameters>;
}

/**
 * "Add a bonus" (owner, 13 Dec 2026): HR fills in who, how much and when, sees every person's
 * amount, and sends them for a second person to approve. Only for somebody who may record pay.
 */

type Listed<T> = { readonly items: readonly T[] } | readonly T[];

const itemChoices = async (language: Language) => {
  const components = await apiRead<Listed<CompensationComponentView>>('/compensation/components');
  return bonusComponents(listOf(components)).map((one) => ({
    value: one.componentId,
    label: nameIn(one.name, language) ?? one.code,
  }));
};

const BATCH = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const Refused = ({ t }: { readonly t: Translate }): ReactNode => (
  <Card className="p-6">
    <p className="text-sm">{t('admin.bonus.problem.forbidden')}</p>
  </Card>
);

const Body = async ({
  t,
  language,
  request,
  preview,
  batch,
}: {
  readonly t: Translate;
  readonly language: Language;
  readonly request: BonusRequest | undefined;
  readonly preview: boolean;
  /** The batch of a send that partly failed, kept so a second send cannot pay anyone twice. */
  readonly batch: string | undefined;
}): Promise<ReactNode> => {
  const problem = request === undefined ? undefined : problemOf(request);
  if (preview && request !== undefined && problem === undefined) {
    const worked = await previewBonus(request, language);
    return (
      <BonusPreviewView
        t={t}
        language={language}
        request={request}
        preview={worked}
        batch={batch !== undefined && BATCH.test(batch) ? batch : randomUUID()}
      />
    );
  }
  const [departments, employees, items] = await Promise.all([
    unitChoices(language),
    employmentChoices(language, { inForceOnly: true }),
    itemChoices(language),
  ]);
  return (
    <>
      {preview && problem !== undefined ? (
        <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-900">
          {t(`admin.bonus.problem.${problem}`)}
        </p>
      ) : null}
      <BonusForm
        t={t}
        language={language}
        request={request}
        departments={departments}
        employees={employees}
        items={items}
        today={companyToday()}
      />
    </>
  );
};

const BonusPage = async ({ searchParams }: PageProps): Promise<ReactNode> => {
  const context = await pageContext('/compensation/bonus', searchParams);
  const { language, t, profile } = context;
  const flash = await readFlash(context.parameter('r'));
  const asked = context.parameter('payableOn') !== undefined;
  const request = asked ? bonusRequestOf((name) => context.parameter(name)) : undefined;
  return (
    <div
      dir={directionOf(language)}
      lang={language}
      className="mx-auto flex max-w-4xl flex-col gap-6 p-8"
    >
      <header className="flex flex-col gap-1">
        <a href={`/compensation?lang=${language}`} className="text-sm text-muted-foreground">
          {t('admin.bonus.back')}
        </a>
        <h1 className="font-display text-3xl font-semibold">{t('admin.bonus.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('admin.bonus.lead')}</p>
      </header>
      <FlashBanner flash={flash} language={language} />
      {holds(profile, 'compensation.manage') ? (
        <Body
          t={t}
          language={language}
          request={request}
          preview={context.parameter('step') === 'preview'}
          batch={context.parameter('batch')}
        />
      ) : (
        <Refused t={t} />
      )}
    </div>
  );
};

export default BonusPage;
