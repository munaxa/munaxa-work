import type { ReactNode } from 'react';

import { apiRead } from '../shell/api-request';
import { employmentNames } from '../shell/choices';
import type { Language, Translate } from '../shell/locale';
import { holds, type SessionProfile } from '../shell/session-profile';

import { ClaimFigures } from './claim-look';
import type { ClaimTypeView, ClaimView } from './claim-values';
import { ClaimQueue, ClaimTypeForm, ClaimTypes } from './claims';

/**
 * Claims, split by where they belong (owner, 10 Dec 2026): overtime and work from home are worked
 * time, so they sit under Attendance; expense reimbursement is money, so it sits under Pay. The
 * claims, their decisions and their types are the same Leave records as before; each place shows
 * only its own kinds, and a claim type is added there with its kind already chosen.
 */

export const TIME_CLAIMS = ['overtime', 'remote_work'] as const;
export const MONEY_CLAIMS = ['expense'] as const;

export interface ClaimsData {
  readonly claims: readonly ClaimView[] | undefined;
  readonly types: readonly ClaimTypeView[];
  readonly names: ReadonlyMap<string, string>;
}

export const loadClaims = async (
  profile: SessionProfile | undefined,
  language: Language,
): Promise<ClaimsData> => {
  const canRead = holds(profile, 'leave.read');
  const [claims, types, names] = await Promise.all([
    canRead ? apiRead<readonly ClaimView[]>('/leave/claims') : Promise.resolve(undefined),
    apiRead<readonly ClaimTypeView[]>('/leave/claim-types'),
    canRead ? employmentNames(language) : Promise.resolve(new Map<string, string>()),
  ]);
  return { claims, types: types ?? [], names };
};

export const ClaimsPanel = ({
  t,
  language,
  back,
  profile,
  kinds,
  data,
  show = 'all',
  typesHref,
}: {
  /**
   * `work`: the figures and the queue only, with a shortcut to the claim types, which are in
   * Settings (owner, 13 Dec 2026). `types`: the claim types and their form only.
   */
  readonly show?: 'all' | 'work' | 'types';
  readonly typesHref?: string;
  readonly t: Translate;
  readonly language: Language;
  readonly back: string;
  readonly profile: SessionProfile | undefined;
  readonly kinds: readonly string[];
  readonly data: ClaimsData;
}): ReactNode => {
  const shared = { t, language, back };
  const canManage = holds(profile, 'leave.policy.manage');
  const claims = (data.claims ?? []).filter((claim) => kinds.includes(claim.kind));
  const work = show !== 'types';
  const types = show !== 'work';
  return (
    <div className="flex flex-col gap-6">
      {!work || data.claims === undefined ? null : (
        <>
          <ClaimFigures t={t} claims={claims} kinds={kinds} queue="#claims-queue" />
          <div id="claims-queue" className="max-w-5xl">
            <ClaimQueue
              {...shared}
              claims={claims}
              names={data.names}
              canDecide={holds(profile, 'leave.approve')}
            />
          </div>
        </>
      )}
      {types ? (
        <div className="flex max-w-5xl flex-col gap-6">
          <ClaimTypes
            {...shared}
            types={data.types.filter((type) => kinds.includes(type.kind))}
            canManage={canManage}
          />
          {canManage ? <ClaimTypeForm {...shared} kinds={kinds} /> : null}
        </div>
      ) : null}
      {show === 'work' && canManage && typesHref !== undefined ? (
        <a
          href={typesHref}
          className="text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          {t('admin.claims.typesInSettings')} →
        </a>
      ) : null}
    </div>
  );
};
