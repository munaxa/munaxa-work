import type { LeavePolicyView, LeaveTypeView } from '@work/leave/contracts';

import type { Language, Translate } from '../shell/locale';
import { capShown, documentRuleOf } from './revise-values';
import { unitOf } from './type-values';

/**
 * The words in each column of the one leave-type table in Settings › Leave (owner, 20 Dec 2026):
 * days a year, the rules a request is checked against, and who approves. A type's rule is the one
 * in force: the published one, else the draft waiting to be published.
 */

const DAY_MINUTES = 480;

const days = (minutes: number): string => String(Math.round((minutes / DAY_MINUTES) * 10) / 10);

export const nameIn = (
  name: { readonly en: string; readonly ar: string },
  language: Language,
): string => name[language] || name[language === 'ar' ? 'en' : 'ar'];

export const otherName = (
  name: { readonly en: string; readonly ar: string },
  language: Language,
): string => (language === 'ar' ? name.en : name.ar);

/** The rule a type's requests answer to now. */
export const ruleOfType = (
  type: LeaveTypeView,
  rules: readonly LeavePolicyView[],
): LeavePolicyView | undefined => {
  const own = rules.filter((rule) => rule.leaveTypeId === type.leaveTypeId);
  return (
    own.find((rule) => rule.status === 'published') ?? own.find((rule) => rule.status === 'draft')
  );
};

/** "14 · 21 after 5 years"; for hours, the yearly cap; "No limit" when nothing is set. */
export const daysAYear = (
  t: Translate,
  type: LeaveTypeView,
  rule: LeavePolicyView | undefined,
): string => {
  const bands = rule?.serviceBands ?? [];
  if (type.unit !== 'hours' && bands.length > 0) {
    return bands
      .map((band, index) =>
        index === 0
          ? days(band.minutes)
          : t('admin.leaveSettings.afterYears')
              .replace('{days}', days(band.minutes))
              .replace('{years}', String(band.fromYears)),
      )
      .join(' · ');
  }
  const unit = unitOf(type.unit);
  const cap = capShown(rule?.limits, 'perYear', unit);
  return cap === ''
    ? t('admin.leaveSettings.noLimit')
    : t(`admin.leaveSettings.perYear.${unit}`).replace('{count}', cap);
};

/** "3 days notice · most 14 at once · document needed". */
export const rulesText = (
  t: Translate,
  type: LeaveTypeView,
  rule: LeavePolicyView | undefined,
): string => {
  if (rule === undefined) return t('admin.leaveSettings.noRule');
  const unit = unitOf(type.unit);
  const notice = rule.limits?.minimumNoticeDays ?? 0;
  const atOnce =
    capShown(rule.limits, 'perRequest', unit) || capShown(rule.limits, 'consecutive', unit);
  const document = documentRuleOf(
    rule.limits?.attachmentRequiredBeyondMinutes,
    type.requiresAttachment,
  );
  const parts = [
    notice > 0 ? t('admin.leaveSettings.notice').replace('{days}', String(notice)) : '',
    atOnce === '' ? '' : t(`admin.leaveSettings.atOnce.${unit}`).replace('{count}', atOnce),
    document === 'none' ? '' : t(`admin.leaveSetup.documentRule.${document}`),
  ].filter((part) => part !== '');
  return parts.length === 0 ? t('admin.leaveSettings.noRules') : parts.join(' · ');
};

/** Who decides, in order, as words. */
export const approversOf = (t: Translate, rule: LeavePolicyView | undefined): readonly string[] => {
  if (rule === undefined) return [];
  const steps = rule.approvalSteps ?? [];
  return steps.length === 0
    ? [t('admin.flows.anyApprover').replace('{count}', String(rule.approvalsRequired))]
    : steps.map((step) => t(`admin.leaveSteps.step.${step}`));
};
