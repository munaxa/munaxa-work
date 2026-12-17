import 'reflect-metadata';

import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { DefineComponentBody } from '@work/compensation';
import { describe, expect, it } from 'vitest';

/**
 * "Add a bonus" and "Add an allowance" send a country pack's treatment code, such as
 * `jo.variable_bonus`. The API's own validation refused the dot and the underscore before the
 * domain could accept them (owner test, 17 Dec 2026). This runs the body through the same pipe the
 * application uses.
 */

const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

const body = (payrollTreatmentCode: string): Record<string, unknown> => ({
  code: 'bonus',
  name: { en: 'Bonus', ar: 'مكافأة' },
  kind: 'one_time',
  calculationBasis: 'fixed_amount',
  roundingMode: 'half-up',
  payrollTreatmentCode,
});

const validated = (value: Record<string, unknown>): Promise<unknown> =>
  pipe.transform(value, { type: 'body', metatype: DefineComponentBody });

describe('a pay item body with a country pack treatment code', () => {
  it.each(['jo.variable_bonus', 'jo.annual_grant', 'jo.fixed_allowance', 'jo.site_allowance'])(
    'accepts %s',
    async (code) => {
      await expect(validated(body(code))).resolves.toBeInstanceOf(DefineComponentBody);
    },
  );

  it('still refuses a code that is not one', async () => {
    await expect(validated(body('Jo Bonus!'))).rejects.toBeInstanceOf(BadRequestException);
  });

  it('says so in words, never with the pattern', async () => {
    const refused = await validated(body('.bad')).catch((error: unknown) => error);
    expect(JSON.stringify((refused as BadRequestException).getResponse())).not.toContain('/^');
  });
});
