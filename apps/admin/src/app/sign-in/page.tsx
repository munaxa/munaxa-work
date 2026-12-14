import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Button, Card } from '@munaxa/ui';

import { saveSignInRule } from '../../sign-in/actions';
import { AccessState } from '../../shell/access-state';
import { apiOutcome } from '../../shell/api-request';
import { FlashBanner } from '../../shell/form-kit';
import { directionOf, type Translate } from '../../shell/locale';
import { PageHeading } from '../../shell/page-tabs';
import { pageContext, type SearchParameters } from '../../shell/page-context';

/**
 * Settings > Sign-in and passkeys (Identity ADR-0018, owner 14 Dec 2026): may people who have a
 * passkey still sign in with their password? Three answers; nobody without a passkey is ever
 * refused their password. Behind `identity.membership.manage`; Identity decides and audits.
 */

export const metadata: Metadata = { title: 'Sign-in and passkeys' };

const RULES = ['everyone', 'admins-and-hr', 'passkey-holders'] as const;
type PasswordRule = (typeof RULES)[number];

interface SignInRule {
  readonly passkeysAvailable: boolean;
  readonly passwordRule: PasswordRule;
  readonly stats: {
    readonly people: number;
    readonly peopleWithPasskey: number;
    readonly adminsAndHr: number;
    readonly adminsAndHrWithPasskey: number;
  };
}

const Figure = ({
  label,
  value,
}: {
  readonly label: string;
  readonly value: number;
}): ReactNode => (
  <Card className="flex flex-col gap-1 p-4">
    <span className="text-sm text-muted-foreground">{label}</span>
    <bdi dir="ltr" className="text-2xl font-semibold">
      {value}
    </bdi>
  </Card>
);

const RuleForm = ({
  t,
  rule,
  back,
}: {
  readonly t: Translate;
  readonly rule: SignInRule;
  readonly back: string;
}): ReactNode => (
  <Card className="flex flex-col gap-4 p-6">
    <form action={saveSignInRule} className="flex flex-col gap-4">
      <input type="hidden" name="back" value={back} />
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-2 text-lg font-medium">{t('admin.signIn.question')}</legend>
        {RULES.map((value) => (
          <label
            key={value}
            className="flex cursor-pointer items-start gap-3 rounded-md border border-border p-4 has-[:checked]:border-[#5b1a2b] has-[:checked]:bg-muted"
          >
            <input
              type="radio"
              name="passwordRule"
              value={value}
              defaultChecked={rule.passwordRule === value}
              className="mt-1"
            />
            <span className="flex flex-col gap-1">
              <span className="font-medium">{t(`admin.signIn.rule.${value}.label`)}</span>
              <span className="text-sm text-muted-foreground">
                {t(`admin.signIn.rule.${value}.hint`)}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="text-sm text-muted-foreground">{t('admin.signIn.note')}</p>
      <p className="text-sm text-muted-foreground">{t('admin.signIn.appliesEverywhere')}</p>
      <div>
        <Button type="submit">{t('admin.signIn.save')}</Button>
      </div>
    </form>
  </Card>
);

const SignInPage = async ({
  searchParams,
}: {
  readonly searchParams: Promise<SearchParameters>;
}): Promise<ReactNode> => {
  const context = await pageContext('/sign-in', searchParams);
  const { language, t, back } = context;
  const outcome = await apiOutcome<SignInRule>('/identity/sign-in-rule');
  const own = `/api/auth/passkeys?lang=${language}&product=work&returnTo=${encodeURIComponent(back)}`;

  return (
    <div dir={directionOf(language)} lang={language} className="flex flex-col gap-6 p-8">
      <PageHeading title={t('admin.signIn.title')} lead={t('admin.signIn.lead')} />
      <FlashBanner flash={context.flash} language={language} />
      {outcome.kind !== 'ok' ? (
        <AccessState state={outcome.kind} language={language} screen={t('admin.nav.signIn')} />
      ) : !outcome.value.passkeysAvailable ? (
        <p className="text-sm text-muted-foreground">{t('admin.signIn.unavailable')}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            <Figure label={t('admin.signIn.figures.people')} value={outcome.value.stats.people} />
            <Figure
              label={t('admin.signIn.figures.withPasskey')}
              value={outcome.value.stats.peopleWithPasskey}
            />
            <Figure
              label={t('admin.signIn.figures.adminsAndHr')}
              value={outcome.value.stats.adminsAndHr}
            />
            <Figure
              label={t('admin.signIn.figures.adminsAndHrWithPasskey')}
              value={outcome.value.stats.adminsAndHrWithPasskey}
            />
          </div>
          <RuleForm t={t} rule={outcome.value} back={back} />
        </>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-medium">{t('admin.signIn.own')}</h2>
        <a className="underline underline-offset-4" href={own}>
          {t('admin.signIn.ownLink')}
        </a>
      </section>
    </div>
  );
};

export default SignInPage;
