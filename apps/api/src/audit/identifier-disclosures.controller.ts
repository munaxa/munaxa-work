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

/** The permission that lets a person see identifier values is the one that lets them see who did. */
export const DISCLOSURE_AUDIT_PERMISSION = 'people.identifier.read-value';

const MAX_SIZE = 100;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A name in both first-class languages, as the stores hold it. */
export interface BilingualName {
  readonly en?: string;
  readonly ar?: string;
}

export interface IdentifierDisclosureView {
  readonly disclosureId: string;
  readonly personId: string;
  readonly personName?: BilingualName;
  readonly identifierType: string;
  /** As recorded: `user:<workforce user id>`. */
  readonly actor: string;
  /** The actor's name in this company, when the ledger can say it. */
  readonly actorName?: BilingualName;
  readonly disclosedAt: string;
}

export interface IdentifierDisclosurePage {
  readonly items: readonly IdentifierDisclosureView[];
  readonly total: number;
  readonly page: number;
  readonly size: number;
}

/** The current legal name of a person. */
const PERSON_NAME = `
  (select pn.legal_name from person_name pn
    where pn.person_id = d.person_id and pn.deleted_at is null
      and pn.effective_from <= now() and (pn.effective_to is null or pn.effective_to > now())
    order by pn.effective_from desc limit 1)`;

/**
 * The actor's name: their business display name, else the legal name behind their primary job.
 * An actor that is not `user:<uuid>` (a system process) has no name and stays as recorded.
 */
const ACTOR_NAME = `
  (select coalesce(
      (select bp.display_name from business_profile bp
        where bp.membership_id = m.id and bp.deleted_at is null limit 1),
      (select pn.legal_name from employment_link l
         join employment e on e.id = l.employment_id and e.deleted_at is null
         join person_name pn on pn.person_id = e.person_id and pn.deleted_at is null
        where l.membership_id = m.id and l.deleted_at is null and l.status = 'active'
          and pn.effective_from <= now() and (pn.effective_to is null or pn.effective_to > now())
        order by l.is_primary desc, pn.effective_from desc limit 1))
     from tenant_membership m
    where d.actor ~ '^user:[0-9a-fA-F-]{36}$'
      and m.workforce_user_id = substring(d.actor from 6)::uuid
      and m.deleted_at is null
    limit 1)`;

const FILTER = `
  where d.deleted_at is null
    and ($1::uuid is null or d.person_id = $1::uuid)
    and ($2::timestamptz is null or d.disclosed_at >= $2::timestamptz)
    and ($3::timestamptz is null or d.disclosed_at < $3::timestamptz)`;

const LIST = `
  select d.id, d.person_id, d.identifier_type, d.actor, d.disclosed_at,
         ${PERSON_NAME} as person_name, ${ACTOR_NAME} as actor_name
    from identifier_disclosure d
  ${FILTER}
   order by d.disclosed_at desc, d.id desc
   limit $4 offset $5`;

const COUNT = `select count(*)::int as total from identifier_disclosure d ${FILTER}`;

interface DisclosureRow {
  readonly id: string;
  readonly person_id: string;
  readonly identifier_type: string;
  readonly actor: string;
  readonly disclosed_at: Date | string;
  readonly person_name: unknown;
  readonly actor_name: unknown;
}

const nameOf = (value: unknown): BilingualName | undefined => {
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  const en = typeof record['en'] === 'string' ? record['en'] : undefined;
  const ar = typeof record['ar'] === 'string' ? record['ar'] : undefined;
  if (en === undefined && ar === undefined) return undefined;
  return { ...(en === undefined ? {} : { en }), ...(ar === undefined ? {} : { ar }) };
};

const instantOf = (value: Date | string): string =>
  value instanceof Date ? value.toISOString() : new Date(value).toISOString();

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

const viewOf = (row: DisclosureRow): IdentifierDisclosureView => {
  const personName = nameOf(row.person_name);
  const actorName = nameOf(row.actor_name);
  return {
    disclosureId: row.id,
    personId: row.person_id,
    ...(personName === undefined ? {} : { personName }),
    identifierType: row.identifier_type,
    actor: row.actor,
    ...(actorName === undefined ? {} : { actorName }),
    disclosedAt: instantOf(row.disclosed_at),
  };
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
