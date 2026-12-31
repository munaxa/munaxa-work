import { Controller, Get, Inject, Req, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { UnitOfWork } from '@work/kernel';
import type { IdentityRequestContext } from '@work/identity';

import { currentGrants } from '../identity/request-grants.js';
import { UNIT_OF_WORK } from '../persistence/database.module.js';

/** A name in both first-class languages, as the stores hold it. */
export interface BilingualName {
  readonly en?: string;
  readonly ar?: string;
}

/**
 * Who the caller is in the tenant they are acting in: what the Admin header and menu need.
 *
 * Everything here is about the caller themselves, never about anybody else, which is why it needs
 * no Work permission: a member may always learn their own name, their own company's name, their own
 * language and which of their own permissions are in force. It changes nothing and grants nothing.
 */
export interface SessionProfile {
  readonly tenantId: string;
  readonly membershipId: string;
  /** The Work permissions in force for this request, sorted. What the server will check. */
  readonly grants: readonly string[];
  /** The member's business display name, or the legal name of their primary job's person. */
  readonly displayName?: BilingualName;
  /** The company's registered name, or the name of its top-level unit. */
  readonly organizationName?: BilingualName;
  /** The member's own language preference, when they set one. */
  readonly preferredLanguage?: string;
  /** The tenant's default language, when the company configured one. */
  readonly tenantLanguage?: string;
  /**
   * Whether the person's Munaxa account belongs to more than one organisation, so the Admin offers
   * "Switch organisation" only to somebody with another one (owner, 31 Dec 2026). Absent when
   * Identity did not say. Never an access decision.
   */
  readonly severalOrganisations?: boolean;
}

const PROFILE_NAME = `
  select display_name as name from business_profile
   where membership_id = $1 and deleted_at is null limit 1`;

/** The legal name in force today of the person behind the member's primary job. */
const PERSON_NAME = `
  select pn.legal_name as name
    from employment_link l
    join employment e on e.id = l.employment_id and e.deleted_at is null
    join person_name pn on pn.person_id = e.person_id and pn.deleted_at is null
   where l.membership_id = $1 and l.deleted_at is null and l.status = 'active'
     and pn.effective_from <= now() and (pn.effective_to is null or pn.effective_to > now())
   order by l.is_primary desc, pn.effective_from desc
   limit 1`;

const LEGAL_ENTITY_NAME = `
  select registered_name as name from legal_entity
   where deleted_at is null and status <> 'closed'
   order by effective_from asc limit 1`;

/** A unit with no open placement under a parent is a root of the structure. */
const ROOT_UNIT_NAME = `
  select u.name as name from organization_unit u
   where u.deleted_at is null and u.status <> 'closed'
     and not exists (
       select 1 from organization_unit_placement p
        where p.unit_id = u.id and p.parent_unit_id is not null
          and p.deleted_at is null and p.effective_to is null)
   order by u.effective_from asc limit 1`;

const MEMBER_LANGUAGE = `
  select language from user_preference where membership_id = $1 and deleted_at is null limit 1`;

const TENANT_LANGUAGE = `
  select language from tenant_settings where deleted_at is null limit 1`;

const nameOf = (rows: readonly { readonly name?: unknown }[]): BilingualName | undefined => {
  const value = rows[0]?.name;
  if (typeof value !== 'object' || value === null) return undefined;
  const record = value as Record<string, unknown>;
  const en = typeof record['en'] === 'string' ? record['en'] : undefined;
  const ar = typeof record['ar'] === 'string' ? record['ar'] : undefined;
  if (en === undefined && ar === undefined) return undefined;
  return { ...(en === undefined ? {} : { en }), ...(ar === undefined ? {} : { ar }) };
};

const languageOf = (rows: readonly { readonly language?: unknown }[]): string | undefined => {
  const value = rows[0]?.language;
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
};

/**
 * `GET /api/v1/session/me`.
 *
 * Tenant-scoped like every business route: the guard has already refused a caller with no
 * principal or no membership, and every statement below runs inside the tenant's row-level
 * security, so nothing from another tenant can be read even by a mistaken query.
 *
 * The grants are read from the same request scope the permission checker reads, so the menu the
 * Admin hides is exactly what the server would refuse. Hiding is a courtesy and never the check.
 */
@Controller({ path: 'session', version: '1' })
export class SessionProfileController {
  public constructor(@Inject(UNIT_OF_WORK) private readonly unitOfWork: UnitOfWork) {}

  @Get('me')
  public async me(@Req() request: Request & IdentityRequestContext): Promise<SessionProfile> {
    const membership = request.membership;
    if (request.principal === undefined || membership === undefined) {
      throw new UnauthorizedException('Not authenticated.');
    }
    const grants = [...currentGrants()].sort();

    const found = await this.unitOfWork.execute(async (transaction) => {
      const id = [membership.membershipId];
      const [profile, person, entity, root, memberLanguage, tenantLanguage] = await Promise.all([
        transaction.execute<{ name?: unknown }>(PROFILE_NAME, id),
        transaction.execute<{ name?: unknown }>(PERSON_NAME, id),
        transaction.execute<{ name?: unknown }>(LEGAL_ENTITY_NAME),
        transaction.execute<{ name?: unknown }>(ROOT_UNIT_NAME),
        transaction.execute<{ language?: unknown }>(MEMBER_LANGUAGE, id),
        transaction.execute<{ language?: unknown }>(TENANT_LANGUAGE),
      ]);
      return {
        displayName: nameOf(profile) ?? nameOf(person),
        organizationName: nameOf(entity) ?? nameOf(root),
        preferredLanguage: languageOf(memberLanguage),
        tenantLanguage: languageOf(tenantLanguage),
      };
    });

    return {
      tenantId: membership.tenantId,
      membershipId: membership.membershipId,
      grants,
      ...(found.displayName === undefined ? {} : { displayName: found.displayName }),
      ...(found.organizationName === undefined ? {} : { organizationName: found.organizationName }),
      ...(found.preferredLanguage === undefined
        ? {}
        : { preferredLanguage: found.preferredLanguage }),
      ...(found.tenantLanguage === undefined ? {} : { tenantLanguage: found.tenantLanguage }),
      ...(request.principal.organisations === undefined
        ? {}
        : { severalOrganisations: request.principal.organisations > 1 }),
    };
  }
}
