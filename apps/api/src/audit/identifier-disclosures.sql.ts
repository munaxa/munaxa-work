/**
 * The ledger read behind `GET /api/v1/audit/identifier-disclosures` (M-8): the statements, the row
 * they return, and the view a row becomes. Kept apart from the controller so the controller holds
 * only the request: its permission, its filters and its page.
 */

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

export const LIST = `
  select d.id, d.person_id, d.identifier_type, d.actor, d.disclosed_at,
         ${PERSON_NAME} as person_name, ${ACTOR_NAME} as actor_name
    from identifier_disclosure d
  ${FILTER}
   order by d.disclosed_at desc, d.id desc
   limit $4 offset $5`;

export const COUNT = `select count(*)::int as total from identifier_disclosure d ${FILTER}`;

export interface DisclosureRow {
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

export const viewOf = (row: DisclosureRow): IdentifierDisclosureView => {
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
