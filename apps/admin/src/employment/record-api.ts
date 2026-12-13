import type { AssetClearanceView, AssetView, CustodyPageView } from '@work/assets/contracts';
import type { AttendanceDayView } from '@work/attendance/contracts';
import type { CareerSummaryView } from '@work/career/contracts';
import type { DocumentView } from '@work/documents/contracts';
import type {
  AssignmentView,
  ContractView,
  EmploymentView,
  ReportingLineView,
} from '@work/employment/contracts';
import type { LearningHistoryView } from '@work/learning/contracts';
import type { LeaveBalanceView, LeaveTypeView } from '@work/leave/contracts';
import type {
  IssuedLetterView,
  LetterRequestView,
  LetterTemplateView,
} from '@work/letters/contracts';
import type { OrganizationUnitView, PositionView } from '@work/organization/contracts';
import type { PersonProfileView } from '@work/people/contracts';
import type { ViolationView } from '@work/relations/contracts';
import { apiRead } from '../shell/api-request';
import { employmentOf, type EmploymentSnapshotBody } from '../shell/employment-snapshot';

/**
 * One employee, read from eleven modules.
 *
 * **Why the join is here and not in a module.** No module owns "an employee record": People owns
 * identity, Employment owns the relationship, and each operational module owns its own facts about
 * an employment. A module that assembled the others would be a module that read another's data,
 * which is the one thing the boundaries exist to prevent — so the composition belongs where every
 * other cross-module screen in this portal already puts it: in the presentation layer, over the
 * published contracts, with each module asked its own question.
 *
 * **Each section is its own authorization decision, and that is the point.** Thirteen requests mean
 * thirteen permission checks on the server. A caller who may read an employment but not a salary gets
 * the employment and not the salary, and the screen says a section was withheld rather than
 * rendering it empty — because an empty disciplinary section and a withheld one mean opposite
 * things to whoever is reading.
 *
 * **Custody**: the clearance contract gives the outstanding count; the person's custody list
 * (`GET /assets/custody?employmentId=`, owner 13 Dec 2026) gives what they hold and held, each item
 * named by its tag.
 *
 * **Performance is deliberately absent.** `performance.reviews` filters by cycle, status and
 * manager, and by nothing else: the module states that confirming a review exists for a given
 * employment is itself the disclosure, because it says somebody is being appraised. Adding an
 * `employmentId` filter would be a change to that module's authorization reasoning rather than
 * ordinary product code, so this record says Performance publishes no per-employment read instead
 * of quietly widening one.
 *
 * **Nothing here derives anything.** No total is computed, no status inferred, no name assembled
 * from parts, no date reformatted. Every value on the record is a value a module returned.
 *
 * **What this cannot do yet, and why.** Every business endpoint returns 401 until Platform's
 * authentication adapter is supplied; this repository authenticates nobody, by design (ADR-0032).
 * So these calls are written against the real contracts and fail closed: an unreachable or
 * unauthorized API leaves that section absent, which the screen states, because "not signed in yet"
 * is the expected condition today rather than a fault.
 */

/** How many rows of a per-employee list the record shows. A record is a summary, not an archive. */
const RECENT = 10;

interface Page<TItem> {
  readonly items: readonly TItem[];
}

/**
 * One fetch, failing closed.
 *
 * `cache: 'no-store'` on every read: this is one named person's file, and a cached page of it is a
 * page of personal data sitting somewhere nobody chose. It matters more here than on a listing,
 * because the record carries identifiers, documents and disciplinary history on one screen.
 *
 * `undefined` covers refusal and unreachability alike, deliberately: the screen distinguishes
 * *withheld* from *empty*, which is the distinction that matters to a reader, and it has never
 * needed to distinguish a 403 from a 404 to do that.
 */
const read = async <TValue>(path: string): Promise<TValue | undefined> =>
  apiRead<TValue>(`${path}`);

/**
 * A list, whichever of the two shapes the module answers with: a page (`{ items }`) or, for an
 * employment's own children (assignments, reporting lines, contracts), a bare array. Reading only
 * `.items` turned every bare array into `undefined`, so "Placement and manager" and "Contracts"
 * said "You do not have access" to every role, HR administrators included (walkthrough 2 Dec).
 */
const items = async <TItem>(path: string): Promise<readonly TItem[] | undefined> => {
  const answer = await read<Page<TItem> | readonly TItem[]>(path);
  if (answer === undefined) return undefined;
  return Array.isArray(answer) ? (answer as readonly TItem[]) : (answer as Page<TItem>).items;
};

/**
 * One employee, as far as this deployment could answer.
 *
 * Every field is `| undefined` rather than optional, and that is the shape the record needs: a
 * section asks "did the module answer" and gets a straight answer, and assembling this object needs
 * no conditional per field. Absent means the module did not answer — refused, unreachable, or
 * nobody authenticated — and it is never the same as an empty list.
 */
export interface EmployeeRecord {
  readonly employment: EmploymentView | undefined;
  readonly profile: PersonProfileView | undefined;
  readonly assignments: readonly AssignmentView[] | undefined;
  readonly reportingLines: readonly ReportingLineView[] | undefined;
  readonly contracts: readonly ContractView[] | undefined;
  readonly documents: readonly DocumentView[] | undefined;
  readonly letters: readonly IssuedLetterView[] | undefined;
  /** Letter requests for this employment, so the page can show the ones still waiting. */
  readonly letterRequests: readonly LetterRequestView[] | undefined;
  /** The tenant's letter types, so an issued letter says which letter it is. */
  readonly letterTypes: readonly LetterTemplateView[] | undefined;
  readonly balances: readonly LeaveBalanceView[] | undefined;
  /**
   * The tenant's leave types, so a balance can say which leave it is.
   *
   * A balance carries `leaveTypeId` and no name, and two balances in the same leave year are
   * otherwise two identical rows with different numbers. The list is the tenant's own configuration
   * — a handful of rows, not a table that grows with the workforce — and Leave publishes it.
   */
  readonly leaveTypes: readonly LeaveTypeView[] | undefined;
  readonly attendanceDays: readonly AttendanceDayView[] | undefined;
  readonly career: CareerSummaryView | undefined;
  readonly learning: LearningHistoryView | undefined;
  readonly violations: readonly ViolationView[] | undefined;
  readonly clearance: AssetClearanceView | undefined;
  /** What this person holds now (owner, 13 Dec 2026). */
  readonly custodyNow?: CustodyPageView | undefined;
  /** Their newest custodies, returned ones included, with the server's total. */
  readonly custody?: CustodyPageView | undefined;
  /** Asset tags of the items in `custody`, by asset. */
  readonly custodyTags?: ReadonlyMap<string, string>;
  /**
   * The manager's name, when the reporting line names one and the caller may read them.
   *
   * `GET /employments/:id` returns `personName` when the caller may see the person.
   */
  readonly managerName: Readonly<Record<string, string>> | undefined;
  /**
   * The company's departments and positions by identifier, so the placement shows names (owner
   * request 3 Dec 2026: the job screen showed the department and position as raw identifiers).
   *
   * Organization publishes no read by identifier, but it publishes its catalogue lists, and a
   * company's units and positions are its own configuration rather than a table that grows with the
   * workforce. Closed ones are kept: a past placement names the department it was in.
   */
  readonly unitNames: ReadonlyMap<string, BilingualName>;
  /**
   * Every manager the reporting lines name, by employment, so a past line shows the manager it had
   * rather than today's. Read one by one, as the manager is, and only for lines that name somebody
   * other than the current manager: most jobs have had one or two.
   */
  readonly managerNames: ReadonlyMap<string, Readonly<Record<string, string>>>;
  readonly positionNames: ReadonlyMap<string, BilingualName>;
}

/** A name in both languages, and the code that tells two "Operations" apart. */
export interface BilingualName {
  readonly name: Readonly<Record<string, string>> | undefined;
  readonly code: string;
}

/** How many earlier managers a record names; older lines than that show a short reference. */
const EARLIER_MANAGERS = 5;

/** The largest page the catalogue lists answer; a company with more shows the code for the rest. */
const CATALOGUE = 'page=1&size=100';

const unitNamesOf = (units: readonly OrganizationUnitView[] | undefined) =>
  new Map((units ?? []).map((unit) => [unit.id, { name: unit.name, code: unit.code }] as const));

const positionNamesOf = (positions: readonly PositionView[] | undefined) =>
  new Map(
    (positions ?? []).map(
      (position) => [position.id, { name: position.title, code: position.code }] as const,
    ),
  );

/**
 * The employment itself, asked first and on its own.
 *
 * Every other read is keyed on an employment that exists, so asking for twelve more things about
 * an identifier the API would not resolve is twelve refusals to render nothing with. It also keeps
 * the "no such employment" page a single round trip rather than fifteen.
 */
export const loadEmployment = async (
  employmentId: string,
  asOf?: string,
): Promise<EmploymentView | undefined> =>
  employmentOf(
    await read<EmploymentSnapshotBody>(
      `/employments/${employmentId}${asOf === undefined ? '' : `?asOf=${asOf}`}`,
    ),
  );

/**
 * Every manager the reporting lines name, as a name: today's from the read already made, earlier
 * ones read now, at most `EARLIER_MANAGERS` of them.
 */
const namesOfManagers = async (
  employment: EmploymentView,
  lines: readonly ReportingLineView[] | undefined,
  manager: EmploymentView | undefined,
): Promise<ReadonlyMap<string, Readonly<Record<string, string>>>> => {
  const earlier = [...new Set((lines ?? []).map((line) => line.managerEmploymentId))]
    .filter((managerId) => managerId !== employment.managerEmploymentId)
    .slice(0, EARLIER_MANAGERS);
  const answers = await Promise.all(
    earlier.map(async (managerId) =>
      read<EmploymentSnapshotBody>(`/employments/${managerId}`).then(employmentOf),
    ),
  );
  const names = new Map<string, Readonly<Record<string, string>>>();
  earlier.forEach((managerId, index) => {
    const name = answers[index]?.personName;
    if (name !== undefined) names.set(managerId, name);
  });
  if (employment.managerEmploymentId !== undefined && manager?.personName !== undefined) {
    names.set(employment.managerEmploymentId, manager.personName);
  }
  return names;
};

/**
 * The manager, by employment. Asked only when there is one to ask about: an employment with no
 * manager must not cost a request, and `undefined` in means `undefined` out.
 */
const managerOf = async (
  employment: EmploymentView,
  dated: string,
): Promise<EmploymentView | undefined> =>
  employment.managerEmploymentId === undefined
    ? undefined
    : employmentOf(
        await read<EmploymentSnapshotBody>(
          `/employments/${employment.managerEmploymentId}${dated}`,
        ),
      );

/** The company's departments and positions by identifier, read once for the whole record. */
const catalogueNames = async (): Promise<Pick<EmployeeRecord, 'unitNames' | 'positionNames'>> => {
  const [units, positions] = await Promise.all([
    items<OrganizationUnitView>(`/organization/units?${CATALOGUE}`),
    items<PositionView>(`/organization/positions?${CATALOGUE}`),
  ]);
  return { unitNames: unitNamesOf(units), positionNames: positionNamesOf(positions) };
};

/** Every name the record resolves: the manager's, the earlier managers', departments, positions. */
const namesFor = async (
  catalogue: Promise<Pick<EmployeeRecord, 'unitNames' | 'positionNames'>>,
  employment: EmploymentView,
  lines: readonly ReportingLineView[] | undefined,
  manager: EmploymentView | undefined,
): Promise<
  Pick<EmployeeRecord, 'managerName' | 'managerNames' | 'unitNames' | 'positionNames'>
> => {
  const [names, managerNames] = await Promise.all([
    catalogue,
    namesOfManagers(employment, lines, manager),
  ]);
  return { ...names, managerName: manager?.personName, managerNames };
};

/** The person's letters, their requests, and the letter types that name them. */
const lettersOf = async (
  id: string,
): Promise<Pick<EmployeeRecord, 'letters' | 'letterRequests' | 'letterTypes'>> => {
  const [letters, letterRequests, letterTypes] = await Promise.all([
    items<IssuedLetterView>(`/letters/issued?employmentId=${id}&size=${RECENT}`),
    items<LetterRequestView>(`/letters/requests?employmentId=${id}&size=${RECENT}`),
    items<LetterTemplateView>('/letters/templates'),
  ]);
  return { letters, letterRequests, letterTypes };
};

/** How many past custodies the profile lists; the total is shown beside them. */
const CUSTODY_HISTORY = 50;

const custodyPath = (id: string, query: string): string =>
  `/assets/custody?employmentId=${id}&page=1&${query}`;

/**
 * What the person holds and has held, with each item's tag (owner, 13 Dec 2026).
 *
 * What they hold now is its own read (open custody only, up to 200), so a long history never pushes
 * a held item off the list; the history is the newest 50 with the total beside them.
 */
const custodyOf = async (
  id: string,
): Promise<Pick<EmployeeRecord, 'clearance' | 'custodyNow' | 'custody' | 'custodyTags'>> => {
  const [custodyNow, custody, clearance] = await Promise.all([
    read<CustodyPageView>(custodyPath(id, 'openOnly=true&pageSize=200')),
    read<CustodyPageView>(custodyPath(id, `pageSize=${CUSTODY_HISTORY}`)),
    read<AssetClearanceView>(`/assets/custody/clearance?employmentId=${id}`),
  ]);
  const known = new Map((clearance?.blockers ?? []).map((one) => [one.assetId, one.assetTag]));
  const unknown = [
    ...new Set([...(custodyNow?.items ?? []), ...(custody?.items ?? [])].map((one) => one.assetId)),
  ]
    .filter((assetId) => !known.has(assetId))
    .slice(0, CUSTODY_HISTORY);
  const assets = await Promise.all(
    unknown.map((assetId) => read<AssetView>(`/assets/${encodeURIComponent(assetId)}`)),
  );
  for (const asset of assets) {
    if (asset !== undefined) known.set(asset.assetId, asset.assetTag);
  }
  return { clearance, custodyNow, custody, custodyTags: known };
};

/**
 * Everything else, in one round of parallel requests.
 *
 * Issued together rather than in sequence: fourteen requests one after another is fourteen times the
 * latency for a page that needs all of them before it renders. The page budget is two seconds and
 * a serial chain would spend it on waiting.
 */
export const loadRecord = async (
  employment: EmploymentView,
  asOf?: string,
): Promise<EmployeeRecord> => {
  const id = employment.employmentId;
  const dated = asOf === undefined ? '' : `?asOf=${encodeURIComponent(asOf)}`;
  const catalogue = catalogueNames();

  const [
    profile,
    assignments,
    reportingLines,
    contracts,
    documents,
    letterParts,
    balances,
    leaveTypes,
    attendanceDays,
    career,
    learning,
    violations,
    custodyParts,
    manager,
  ] = await Promise.all([
    read<PersonProfileView>(`/people/${employment.personId}/profile${dated}`),
    items<AssignmentView>(`/employments/${id}/assignments`),
    items<ReportingLineView>(`/employments/${id}/reporting-lines`),
    items<ContractView>(`/employments/${id}/contracts`),
    items<DocumentView>(`/documents?ownerType=employment&ownerId=${id}&size=${RECENT}`),
    lettersOf(id),
    items<LeaveBalanceView>(`/leave/balances?employmentId=${id}&limit=${RECENT}`),
    items<LeaveTypeView>('/leave/types'),
    items<AttendanceDayView>(`/attendance/days?employmentId=${id}&size=${RECENT}`),
    read<CareerSummaryView>(`/career/summary/${id}`),
    read<LearningHistoryView>(`/learning/history/${id}`),
    items<ViolationView>(`/relations/violations?employmentId=${id}&pageSize=${RECENT}`),
    custodyOf(id),
    managerOf(employment, dated),
  ]);
  const names = await namesFor(catalogue, employment, reportingLines, manager);

  return {
    employment,
    profile,
    assignments,
    reportingLines,
    contracts,
    documents,
    ...letterParts,
    balances,
    leaveTypes,
    attendanceDays,
    career,
    learning,
    violations,
    ...custodyParts,
    ...names,
  };
};
