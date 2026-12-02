import {
  success,
  uuidV7,
  type Command,
  type CommandHandler,
  type Query,
  type QueryHandler,
  type Transaction,
  type ValidationFailure,
} from '@work/kernel';

import { civilDateAt } from '../domain/zoned-time.js';
import {
  checkedSite,
  SITE_RULE_MODES,
  type SiteRuleMode,
  type SiteRuleState,
  type WorkSiteState,
} from '../domain/work-site.js';

import { conflicted, currentTenant, notFound, refusedBy } from './attendance-context.js';
import type { AttendanceDependencies } from './attendance-dependencies.js';
import { AttendancePermissions } from './attendance-permissions.js';
import { DEFAULT_ZONE } from './expectation-resolution.js';
import { isUniqueViolation } from './ingest.use-case.js';
import { noAttendanceAudience } from './attendance-audience-port.js';
import { refuse } from '../domain/attendance-rejection.js';
import type { SiteRuleView, WorkSitesView, WorkSiteView } from '../contracts/views.js';

export type { SiteRuleView, WorkSitesView, WorkSiteView };

/**
 * Setting up where people may clock in (ADR-0084): the company's work sites, and who is checked
 * against which site or not at all.
 *
 * Every operation here needs `attendance.policy.manage`, which HR administrators and HR officers
 * hold. Where a person must stand to clock in is attendance policy, and a separate permission would
 * be one more thing every company has to remember to grant before the check could be used.
 */

const siteView = (state: WorkSiteState): WorkSiteView => ({
  id: state.id,
  name: state.name,
  latitude: state.latitude,
  longitude: state.longitude,
  radiusMetres: state.radiusMetres,
  active: state.active,
  version: state.version,
});

const ruleView = (state: SiteRuleState): SiteRuleView => ({
  employmentId: state.employmentId,
  mode: state.mode,
  ...(state.siteId === undefined ? {} : { siteId: state.siteId }),
  version: state.version,
});

export interface ListWorkSites extends Query {
  readonly queryName: 'attendance.list-work-sites';
}

export const listWorkSitesHandler = (
  dependencies: AttendanceDependencies,
): QueryHandler<ListWorkSites, WorkSitesView> => ({
  queryName: 'attendance.list-work-sites',
  permission: AttendancePermissions.policyManage,

  handle: async () =>
    success(
      await dependencies.unitOfWork.execute(async (transaction) => {
        const sites = await dependencies.stores.workSites.all(transaction);
        const rules = await dependencies.stores.siteRules.all(transaction);

        return {
          checking: sites.some((site) => site.active),
          sites: sites.map(siteView),
          rules: rules.map(ruleView),
        };
      }),
    ),
});

export interface DefineWorkSiteCommand extends Command {
  readonly commandName: 'attendance.define-work-site';
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusMetres?: number;
}

export const defineWorkSiteHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<DefineWorkSiteCommand, WorkSiteView> => ({
  commandName: 'attendance.define-work-site',
  permission: AttendancePermissions.policyManage,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const checked = checkedSite(command);

      if (!checked.ok) return refusedBy(checked.error);

      const state: WorkSiteState = {
        id: uuidV7(dependencies.clock.now().getTime()),
        tenantId: currentTenant(),
        ...checked.value,
        active: true,
        version: 1,
      };

      await dependencies.stores.workSites.insert(transaction, state);
      return success(siteView(state));
    }),
});

export interface ChangeWorkSiteCommand extends Command {
  readonly commandName: 'attendance.change-work-site';
  readonly siteId: string;
  readonly expectedVersion: number;
  readonly name: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusMetres: number;
  readonly active: boolean;
}

export const changeWorkSiteHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<ChangeWorkSiteCommand, WorkSiteView> => ({
  commandName: 'attendance.change-work-site',
  permission: AttendancePermissions.policyManage,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const current = await dependencies.stores.workSites.byId(transaction, command.siteId);

      if (current === undefined) return notFound<WorkSiteView>('work_site');
      if (current.version !== command.expectedVersion) return conflicted('version_mismatch');

      const checked = checkedSite(command);

      if (!checked.ok) return refusedBy(checked.error);

      const next: WorkSiteState = {
        ...current,
        ...checked.value,
        active: command.active === true,
      };

      await dependencies.stores.workSites.update(transaction, next, current.version);
      return success(siteView({ ...next, version: current.version + 1 }));
    }),
});

export interface RemoveWorkSiteCommand extends Command {
  readonly commandName: 'attendance.remove-work-site';
  readonly siteId: string;
  readonly expectedVersion: number;
}

/**
 * Removing a site. The rules that named it are removed with it, in the same transaction, so the
 * people who were held to it fall back to "any active site" visibly rather than through a dangling
 * identifier.
 */
export const removeWorkSiteHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<RemoveWorkSiteCommand, { readonly removed: true }> => ({
  commandName: 'attendance.remove-work-site',
  permission: AttendancePermissions.policyManage,

  handle: async (command) =>
    dependencies.unitOfWork.execute(async (transaction) => {
      const current = await dependencies.stores.workSites.byId(transaction, command.siteId);

      if (current === undefined) return notFound<{ readonly removed: true }>('work_site');
      if (current.version !== command.expectedVersion) return conflicted('version_mismatch');

      const rules = await dependencies.stores.siteRules.all(transaction);

      for (const rule of rules.filter((item) => item.siteId === current.id)) {
        await dependencies.stores.siteRules.remove(transaction, rule.id, rule.version);
      }
      await dependencies.stores.workSites.remove(transaction, current.id, current.version);
      return success({ removed: true as const });
    }),
});

/** `any`: no rule, any active site. `site`: the named site only. `remote`: not checked. */
export type SiteRuleChoice = 'any' | SiteRuleMode;

export const SITE_RULE_CHOICES: readonly SiteRuleChoice[] = ['any', ...SITE_RULE_MODES];

export interface SetSiteRuleCommand extends Command {
  readonly commandName: 'attendance.set-site-rule';
  readonly employmentId: string;
  readonly choice: SiteRuleChoice;
  readonly siteId?: string;
}

export const validateSiteRule = (command: SetSiteRuleCommand): readonly ValidationFailure[] => [
  ...((SITE_RULE_CHOICES as readonly string[]).includes(command.choice)
    ? []
    : [{ field: 'choice', message: 'any, site or remote' }]),
  ...(command.choice === 'site' && (typeof command.siteId !== 'string' || command.siteId === '')
    ? [{ field: 'siteId', message: 'required when choice is site' }]
    : []),
];

export interface SiteRuleSet {
  readonly employmentId: string;
  readonly choice: SiteRuleChoice;
  readonly siteId?: string;
}

/** Writes the standing rule for one employment: removes it for `any`, else inserts or replaces. */
const writeRule = async (
  dependencies: AttendanceDependencies,
  transaction: Transaction,
  command: SetSiteRuleCommand,
  current: SiteRuleState | undefined,
): Promise<SiteRuleSet> => {
  if (command.choice === 'any') {
    if (current !== undefined) {
      await dependencies.stores.siteRules.remove(transaction, current.id, current.version);
    }
    return { employmentId: command.employmentId, choice: 'any' };
  }
  const mode: SiteRuleMode = command.choice;
  const site = mode === 'site' && command.siteId !== undefined ? { siteId: command.siteId } : {};

  if (current === undefined) {
    await dependencies.stores.siteRules.insert(transaction, {
      id: uuidV7(dependencies.clock.now().getTime()),
      tenantId: currentTenant(),
      employmentId: command.employmentId,
      mode,
      ...site,
      version: 1,
    });
  } else {
    const { siteId: _previous, ...rest } = current;

    await dependencies.stores.siteRules.update(
      transaction,
      { ...rest, mode, ...site },
      current.version,
    );
  }
  return { employmentId: command.employmentId, choice: mode, ...site };
};

export const setSiteRuleHandler = (
  dependencies: AttendanceDependencies,
): CommandHandler<SetSiteRuleCommand, SiteRuleSet> => ({
  commandName: 'attendance.set-site-rule',
  permission: AttendancePermissions.policyManage,
  validate: validateSiteRule,

  handle: async (command) => {
    const today = civilDateAt(dependencies.clock.now(), DEFAULT_ZONE);
    // An employment of this tenant, read through Employment's port: an identifier from another
    // tenant, or one that never existed, is "not found" rather than a rule nobody can see.
    const employment = await dependencies.employment.find(command.employmentId, today);

    if (employment === undefined) return notFound<SiteRuleSet>('employment');
    // Nobody sets their own rule: an HR officer could otherwise exempt themselves from the check,
    // the same separation corrections keep between requesting and deciding (security review L-1).
    const own = await (dependencies.audience ?? noAttendanceAudience).ownEmployment();

    if (own !== undefined && own === command.employmentId) {
      const refused = refuse<SiteRuleSet>('site_rule_for_yourself');

      if (!refused.ok) return refusedBy<SiteRuleSet>(refused.error);
    }

    return dependencies.unitOfWork.execute(async (transaction) => {
      if (command.choice === 'site') {
        const site = await dependencies.stores.workSites.byId(transaction, command.siteId ?? '');

        if (site === undefined) return notFound<SiteRuleSet>('work_site');
      }
      const current = await dependencies.stores.siteRules.forEmployment(
        transaction,
        command.employmentId,
      );

      try {
        return success(await writeRule(dependencies, transaction, command, current));
      } catch (error: unknown) {
        // Two first rules for one person at once: the unique index decides, and the loser is told
        // to read again rather than shown a server error.
        if (!isUniqueViolation(error)) throw error;
        return conflicted<SiteRuleSet>('site_rule_changed');
      }
    });
  },
});
