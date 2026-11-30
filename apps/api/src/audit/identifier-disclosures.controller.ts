import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  Inject,
  Query,
} from '@nestjs/common';
import type { UnitOfWork } from '@work/kernel';

import { currentGrants } from '../identity/request-grants.js';
import { UNIT_OF_WORK } from '../persistence/database.module.js';
import {
  COUNT,
  LIST,
  viewOf,
  type DisclosureRow,
  type IdentifierDisclosurePage,
} from './identifier-disclosures.sql.js';

export type {
  BilingualName,
  IdentifierDisclosurePage,
  IdentifierDisclosureView,
} from './identifier-disclosures.sql.js';

/** The permission that lets a person see identifier values is the one that lets them see who did. */
export const DISCLOSURE_AUDIT_PERMISSION = 'people.identifier.read-value';

const MAX_SIZE = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const positive = (raw: string | undefined, fallback: number, name: string): number => {
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new BadRequestException(`${name}: must be a whole number of at least 1`);
  }
  return value;
};

const instantFilter = (raw: string | undefined, name: string): string | null => {
  if (raw === undefined || raw === '') return null;
  if (Number.isNaN(Date.parse(raw))) throw new BadRequestException(`${name}: must be a date`);
  return raw;
};

/**
 * `GET /api/v1/audit/identifier-disclosures`: who was shown which person's government identifier,
 * and when, newest first (M-8).
 *
 * Read-only and tenant-scoped: the statements run inside the tenant's row-level security. Gated by
 * `people.identifier.read-value`, because a person who may see the values is the person who
 * answers for who else saw them; anybody else is refused rather than shown an empty ledger.
 */
@Controller({ path: 'audit', version: '1' })
export class IdentifierDisclosuresController {
  public constructor(@Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork) {}

  @Get('identifier-disclosures')
  public async list(
    @Query('personId') personId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') rawPage?: string,
    @Query('size') rawSize?: string,
  ): Promise<IdentifierDisclosurePage> {
    if (!currentGrants().has(DISCLOSURE_AUDIT_PERMISSION)) {
      throw new ForbiddenException(`Requires ${DISCLOSURE_AUDIT_PERMISSION}.`);
    }
    if (personId !== undefined && personId !== '' && !UUID.test(personId)) {
      throw new BadRequestException('personId: must be an identifier');
    }
    const page = positive(rawPage, 1, 'page');
    const size = Math.min(positive(rawSize, 50, 'size'), MAX_SIZE);
    const filter = [
      personId === undefined || personId === '' ? null : personId,
      instantFilter(from, 'from'),
      instantFilter(to, 'to'),
    ];

    return this.unitOfWork.execute(async (transaction) => {
      const [rows, counted] = await Promise.all([
        transaction.execute<DisclosureRow>(LIST, [...filter, size, (page - 1) * size]),
        transaction.execute<{ total: number }>(COUNT, filter),
      ]);
      return { items: rows.map(viewOf), total: counted[0]?.total ?? 0, page, size };
    });
  }
}
