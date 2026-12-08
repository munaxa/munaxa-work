import { describe, expect, it } from 'vitest';

import type { CountryRuleInput, CountryRulePort } from '../domain/country-rule.js';
import { ADMIN, APPROVER, calculated, configured, leaveFacts } from './payroll-scenarios.js';
import { send } from './payroll-test-harness.js';

/**
 * An approved overtime claim is paid once (security review L-1, 8 Dec 2026). Leave publishes the
 * approved claims of the last year; a claim already on a finalized, unreversed run is left out of
 * the next snapshot, and one approved after its own month was paid is still paid, next time.
 */

const claim = (claimId: string, workDate: string) => ({
  claimId,
  workDate,
  minutes: 60,
  dayKind: 'working',
});

/** A pack that pays every overtime claim it is given, naming the claims on the line. */
const paying = (seen: string[][]): CountryRulePort => ({
  apply: (input: CountryRuleInput) => {
    const ids = (input.snapshot.leave?.overtime ?? []).map((c) => c.claimId);
    seen.push(ids);
    if (ids.length === 0) return undefined;
    return {
      earnings: [
        {
          code: 'jo-overtime-125',
          payrollTreatmentCode: 'jo.overtime',
          amount: {
            amountMinor: 1_000n,
            currencyCode: input.currencyCode,
            currencyExponent: input.currencyExponent,
          },
          calculationReason: 'jo_overtime_working_day',
          statutorySourceCode: 'JO-LL-Art59',
          statutory: {
            packId: 'test',
            packVersion: '1',
            ruleIds: [],
            explanationEn: 'Overtime',
            explanationAr: 'عمل إضافي',
            warnings: [],
            claimIds: ids,
          },
        },
      ],
      deductions: [],
    };
  },
});

describe('approved overtime paid once', () => {
  it('pays a claim approved after its month was paid in the next run, and never again', async () => {
    const seen: string[][] = [];
    const configuration = await configured({ countryRules: paying(seen) });
    const { harness, employmentId } = configuration;

    // June: claim A worked and approved in time.
    harness.leave.set(employmentId, leaveFacts({ overtime: [claim('a', '2026-06-10')] }));
    const june = await calculated(configuration);
    await harness.as(APPROVER, () =>
      send(harness, { commandName: 'payroll.approve', payrollRunId: june.payrollRunId }),
    );
    await harness.as(ADMIN, () =>
      send(harness, { commandName: 'payroll.finalize', payrollRunId: june.payrollRunId }),
    );

    // July: Leave states A again (it is within the year) and B, worked in June, approved in July.
    const july = await harness.as(ADMIN, async () => {
      const period = await send<{ payrollPeriodId: string }>(harness, {
        commandName: 'payroll.open-period',
        payrollGroupId: configuration.payrollGroupId,
        code: '2026-07',
        periodStart: '2026-07-01',
        periodEnd: '2026-07-31',
        paymentDate: '2026-08-05',
      });
      await send(harness, {
        commandName: 'payroll.move-period',
        payrollPeriodId: period.payrollPeriodId,
        status: 'open',
        expectedVersion: 1,
      });
      return period.payrollPeriodId;
    });
    harness.leave.set(
      employmentId,
      leaveFacts({ overtime: [claim('a', '2026-06-10'), claim('b', '2026-06-28')] }),
    );
    await calculated({ ...configuration, payrollPeriodId: july });

    expect(seen.at(0)).toEqual(['a']);
    expect(seen.at(-1)).toEqual(['b']);
  });
});
