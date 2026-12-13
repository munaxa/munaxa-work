'use server';

import { apiSend } from '../shell/api-write';
import { backOf, text } from '../shell/form-data';
import { finish, refuse, report } from '../shell/form-result';
import { currentProfile, holds } from '../shell/session-profile';
import { isLanguage } from '../shell/locale';
import {
  bonusQueryOf,
  bonusRequestOf,
  previewBonus,
  problemOf,
  type BonusLine,
  type BonusPreview,
  type BonusRequest,
} from './bonus';

/**
 * Sends a bonus for approval (owner, 13 Dec 2026). The amounts are worked out again here from the
 * salaries Compensation publishes, never taken from the page. Each person's bonus is its own
 * one-time item that asks for a second person's approval, named after this batch so pressing Send
 * twice records nothing new.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

const recordOne = async (
  request: BonusRequest,
  preview: BonusPreview,
  line: BonusLine,
  batch: string,
): Promise<boolean> => {
  const outcome = await apiSend('POST', '/compensation/one-time', {
    employmentId: line.employee.employmentId,
    componentId: request.componentId,
    amount: {
      amountMinor: String(line.amountMinor),
      currencyCode: preview.currency,
      currencyExponent: preview.exponent,
    },
    payableOn: request.payableOn,
    reasonCode: 'bonus',
    ...(request.note === undefined ? {} : { note: request.note.slice(0, 1024) }),
    sourceId: `bonus-${batch}-${line.employee.employmentId}`,
    needsApproval: true,
  });
  return outcome.kind === 'ok';
};

/** Records each person's bonus, one at a time, and counts what went through. */
const recordAll = async (
  request: BonusRequest,
  preview: BonusPreview,
  batch: string,
): Promise<{ sent: number; failed: number }> => {
  let sent = 0;
  let failed = 0;
  for (const line of preview.lines) {
    if (line.amountMinor === undefined || line.amountMinor <= 0n) continue;
    if (await recordOne(request, preview, line, batch)) sent += 1;
    else failed += 1;
  }
  return { sent, failed };
};

export const sendBonus = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const asked = text(form, 'lang');
  const language = isLanguage(asked) ? asked : 'en';
  const batch = text(form, 'batch');
  const request = bonusRequestOf((name) => text(form, name));
  if (!holds(await currentProfile(), 'compensation.manage')) {
    return refuse(back, 'admin.bonus.problem.forbidden');
  }
  const problem = problemOf(request) ?? (UUID.test(batch) ? undefined : 'scope');
  if (problem !== undefined) return refuse(back, `admin.bonus.problem.${problem}`);
  const counts = await recordAll(request, await previewBonus(request, language), batch);
  const done = `/compensation?lang=${language}#one-time`;
  // Back to the same preview with the same batch, so sending again after a partial failure records
  // only the people still missing and never a second bonus for the others (review L-2).
  const again = `/compensation/bonus?lang=${language}&${bonusQueryOf(request)}&step=preview&batch=${batch}`;
  return report(
    counts.failed > 0 ? again : done,
    counts.failed > 0 ? 'danger' : 'success',
    'admin.bonus.sent',
    counts,
  );
};

/** The one-time pay item a bonus is paid as, when the company has none yet. */
export const defineBonusItem = async (form: FormData): Promise<void> => {
  const back = backOf(form);
  const treatment = text(form, 'treatment');
  if (treatment !== 'jo.variable_bonus' && treatment !== 'jo.annual_grant') {
    return refuse(back, 'admin.bonus.problem.component');
  }
  const annual = treatment === 'jo.annual_grant';
  const defined = await apiSend<{ readonly componentId?: string }>(
    'POST',
    '/compensation/components',
    {
      code: annual ? 'annual-grant' : 'bonus',
      name: annual ? { en: 'Annual grant', ar: 'منحة سنوية' } : { en: 'Bonus', ar: 'مكافأة' },
      kind: 'one_time',
      calculationBasis: 'fixed_amount',
      roundingMode: 'half-up',
      payrollTreatmentCode: treatment,
    },
  );
  const componentId = defined.kind === 'ok' ? defined.value?.componentId : undefined;
  if (componentId === undefined) return finish(defined, back, 'admin.bonus.itemDefined');
  return finish(
    await apiSend('POST', `/compensation/components/${componentId}/publication`, {
      expectedVersion: 1,
    }),
    back,
    'admin.bonus.itemDefined',
  );
};
