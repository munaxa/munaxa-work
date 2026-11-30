import { formatMinor, formatRate, maxOf, minOf, percentOf, sumOf } from '../core/money.js';
import { isApplicable, ruleInForce } from '../core/rules.js';
import type { Warning } from '../core/trace.js';

import type { JordanEmployeeProfile } from './profile.js';
import { EXEMPTIONS, type ExemptionAmounts } from './rules.js';

const fmt = (minor: bigint): string => formatMinor(minor, 3);

// ---------------------------------------------------------------------------------------------
// Exemptions
// ---------------------------------------------------------------------------------------------

export interface ExemptionLine {
  readonly code:
    | 'personal'
    | 'dependants'
    | 'additional_taxpayer'
    | 'additional_spouse'
    | 'additional_children'
    | 'disability';
  readonly en: string;
  readonly ar: string;
  readonly amountMinor: bigint;
  readonly article: string;
}

export interface ExemptionResult {
  readonly ruleId?: string;
  readonly lines: readonly ExemptionLine[];
  readonly totalMinor: bigint;
  /** Blind or totally disabled: no tax at all (Law Art. 4). */
  readonly fullyExempt: boolean;
  readonly warnings: readonly Warning[];
}

/**
 * The annual exemptions this profile is legally entitled to, and nothing it has not shown.
 *
 * - The personal exemption is for a **resident** natural person; it needs no proof.
 * - The dependants exemption is a single amount "however many" dependants, and only with the
 *   family-status certificate. A married employee who has not filed one gets none, and a married
 *   employee whose spouse claims it gets only their documented share.
 * - A non-resident Jordanian may claim the dependants exemption for dependants living in Jordan;
 *   a non-resident non-Jordanian gets no exemption.
 * - Additional exemptions are the documented costs, each capped; the Article 9 total is capped.
 * - Disability (Law Art. 4) is per certified person and outside the Article 9 cap.
 */
export const exemptionsFor = (profile: JordanEmployeeProfile, taxYear: number): ExemptionResult => {
  const rule = ruleInForce(EXEMPTIONS, `${taxYear}-07-01`);

  if (rule === undefined || !isApplicable(rule.status)) {
    return {
      lines: [],
      totalMinor: 0n,
      fullyExempt: false,
      warnings: [
        {
          code: 'exemption_rule_missing',
          severity: 'blocking',
          en: `No verified exemption rule for tax year ${taxYear}.`,
          ar: `لا توجد قاعدة إعفاءات موثقة للسنة الضريبية ${taxYear}.`,
        },
      ],
    };
  }
  if (profile.fullyExemptDisability === true) return fullyExempt(rule.ruleId);

  const amounts = rule.value;
  const warnings: Warning[] = [];
  const article9Lines = article9LinesFor(profile, amounts, warnings);
  const article9 = sumOf(article9Lines.map((line) => line.amountMinor));
  if (article9 > amounts.article9CapMinor) {
    warnings.push({
      code: 'article_9_cap_applied',
      severity: 'info',
      en: `Article 9 exemptions capped at JOD ${fmt(amounts.article9CapMinor)}.`,
      ar: `تم تحديد إعفاءات المادة 9 بسقف ${fmt(amounts.article9CapMinor)} دينار.`,
    });
  }
  const disability = disabilityLine(profile, amounts);

  return {
    ruleId: rule.ruleId,
    lines: [...article9Lines, ...(disability === undefined ? [] : [disability])],
    totalMinor: minOf(article9, amounts.article9CapMinor) + (disability?.amountMinor ?? 0n),
    fullyExempt: false,
    warnings,
  };
};

const fullyExempt = (ruleId: string): ExemptionResult => ({
  ruleId,
  lines: [],
  totalMinor: 0n,
  fullyExempt: true,
  warnings: [
    {
      code: 'fully_exempt_disability',
      severity: 'review',
      en: 'Income treated as fully exempt (blind or total occupational disability, Art. 4). Keep the medical proof on file.',
      ar: 'اعتُبر الدخل معفى بالكامل (كفيف أو عجز كلي، المادة 4). يجب الاحتفاظ بالإثبات الطبي.',
    },
  ],
});

const article9LinesFor = (
  profile: JordanEmployeeProfile,
  amounts: ExemptionAmounts,
  warnings: Warning[],
): ExemptionLine[] => {
  const resident = profile.residency === 'resident';
  const lines: ExemptionLine[] = [];

  if (resident) {
    lines.push({
      code: 'personal',
      en: 'Personal exemption',
      ar: 'الإعفاء الشخصي',
      amountMinor: amounts.personalMinor,
      article: 'Law Art. 9(أ)(1)',
    });
  } else {
    warnings.push({
      code: 'non_resident_no_personal_exemption',
      severity: 'review',
      en: 'Non-resident: no personal exemption (Art. 9 applies to resident natural persons). Confirm residency days.',
      ar: 'غير مقيم: لا يستحق الإعفاء الشخصي (المادة 9 للشخص الطبيعي المقيم). يرجى التحقق من أيام الإقامة.',
    });
  }

  const dependants = dependantsLine(profile, amounts, warnings);
  if (dependants !== undefined) lines.push(dependants);
  if (resident) lines.push(...additionalLines(profile, amounts));
  return lines;
};

const disabilityLine = (
  profile: JordanEmployeeProfile,
  amounts: ExemptionAmounts,
): ExemptionLine | undefined => {
  const count = BigInt(Math.max(0, Math.trunc(profile.certifiedDisabilityPersons ?? 0)));
  if (count === 0n) return undefined;
  return {
    code: 'disability',
    en: `Disability exemption (${count} × JOD ${fmt(amounts.disabilityPerPersonMinor)})`,
    ar: `إعفاء الإعاقة (${count} × ${fmt(amounts.disabilityPerPersonMinor)} دينار)`,
    amountMinor: count * amounts.disabilityPerPersonMinor,
    article: 'Law Art. 4; Instructions Art. 9',
  };
};

const dependantsLine = (
  profile: JordanEmployeeProfile,
  amounts: ExemptionAmounts,
  warnings: Warning[],
): ExemptionLine | undefined => {
  if (!profile.claimsDependantsExemption) return undefined;

  if (!profile.familyStatusCertificateFiled) {
    warnings.push({
      code: 'dependants_without_certificate',
      severity: 'review',
      en: 'Dependants exemption claimed but no family-status certificate is on file; not granted (Instructions Art. 5).',
      ar: 'طُلب إعفاء المعالين دون تقديم شهادة الحالة العائلية؛ لم يُمنح (التعليمات، المادة 5).',
    });
    return undefined;
  }

  const eligible =
    profile.residency === 'resident' ||
    (profile.nationality === 'jordanian' && profile.dependantsResideInJordan === true);

  if (!eligible) {
    warnings.push({
      code: 'non_resident_dependants_not_eligible',
      severity: 'review',
      en: 'Non-resident: the dependants exemption is only for a Jordanian supporting dependants who live in Jordan.',
      ar: 'غير مقيم: إعفاء المعالين للأردني الذي يعيل معالين مقيمين في المملكة فقط.',
    });
    return undefined;
  }

  const share = BigInt(
    Math.min(10_000, Math.max(0, Math.trunc(profile.dependantsShareBasisPoints ?? 10_000))),
  );
  const amount = percentOf(amounts.dependantsMinor, share);
  return {
    code: 'dependants',
    en:
      share === 10_000n
        ? 'Dependants exemption'
        : `Dependants exemption (${formatRate(share)} share)`,
    ar: share === 10_000n ? 'إعفاء المعالين' : `إعفاء المعالين (حصة ${formatRate(share)})`,
    amountMinor: amount,
    article: 'Law Art. 9(أ)(2); Instructions Art. 5',
  };
};

const additionalLines = (
  profile: JordanEmployeeProfile,
  amounts: ExemptionAmounts,
): readonly ExemptionLine[] => {
  const costs = profile.documentedCosts;
  if (costs === undefined) return [];
  const lines: ExemptionLine[] = [];

  const taxpayer = minOf(maxOf(0n, costs.taxpayerMinor ?? 0n), amounts.additionalTaxpayerMinor);
  if (taxpayer > 0n) {
    lines.push({
      code: 'additional_taxpayer',
      en: 'Additional exemption, taxpayer (documented medical, education, rent, housing-loan interest)',
      ar: 'إعفاء إضافي للمكلف (نفقات علاج وتعليم وإيجار وفوائد قرض سكني موثقة)',
      amountMinor: taxpayer,
      article: 'Law Art. 9; Instructions Art. 7(ض)',
    });
  }

  const spouse = minOf(maxOf(0n, costs.spouseMinor ?? 0n), amounts.additionalSpouseMinor);
  if (spouse > 0n) {
    lines.push({
      code: 'additional_spouse',
      en: 'Additional exemption, spouse (documented costs)',
      ar: 'إعفاء إضافي للزوج/الزوجة (نفقات موثقة)',
      amountMinor: spouse,
      article: 'Law Art. 9; Instructions Art. 7(ض)',
    });
  }

  const children = (costs.childrenMinor ?? [])
    .slice(0, amounts.additionalMaxChildren)
    .map((amount) => minOf(maxOf(0n, amount), amounts.additionalPerChildMinor));
  const childTotal = sumOf(children);
  if (childTotal > 0n) {
    lines.push({
      code: 'additional_children',
      en: `Additional exemption, children (${children.filter((c) => c > 0n).length}, max ${amounts.additionalMaxChildren})`,
      ar: `إعفاء إضافي للأبناء (${children.filter((c) => c > 0n).length}، بحد أقصى ${amounts.additionalMaxChildren})`,
      amountMinor: childTotal,
      article: 'Law Art. 9; Instructions Art. 7(ض)',
    });
  }

  return lines;
};
