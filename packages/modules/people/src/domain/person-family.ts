import { checkedCivilDate } from './people-aggregate.js';
import { accept, refuse, type PeopleResult } from './people-rejection.js';
import { isEntityCode } from './people-vocabulary.js';

/**
 * The family and civil facts a company in Jordan asks for when it hires somebody (owner ask,
 * 22 Dec 2026): the mother's name (on social security and civil forms), the spouse, the children
 * and military service. Like a date of birth they are corrections, not a timeline, so they live on
 * the person and are amended in place; like a date of birth they are sensitive and are shown only
 * to a reader holding `people.person.read-sensitive`.
 *
 * The national number, the social security number, a passport and the permits are identifiers,
 * masked and kept on their own entity, and are not here.
 */

export interface PersonChild {
  readonly name: string;
  /** A civil date, like a date of birth anywhere else. */
  readonly dateOfBirth?: string;
}

export interface PersonFamily {
  readonly motherName?: string;
  readonly spouseName?: string;
  readonly children?: readonly PersonChild[];
  /** A tenant code: completed, exempt, postponed, not-required. */
  readonly militaryServiceCode?: string;
}

/** The keys of {@link PersonFamily}, so an amendment can name what it cleared. */
export const FAMILY_FIELDS = [
  'motherName',
  'spouseName',
  'children',
  'militaryServiceCode',
] as const;

export type FamilyField = (typeof FAMILY_FIELDS)[number];

/** Nobody hired has more children than this; a longer list is a pasted mistake. */
export const MOST_CHILDREN = 20;

const NAME_LIMIT = 255;

/** What an amendment sets, and which fields it empties (an empty text or an empty list). */
export interface FamilyChange {
  readonly set: PersonFamily;
  readonly cleared: readonly FamilyField[];
}

const checkedName = (
  value: string | undefined,
  field: FamilyField,
): PeopleResult<string | null | undefined> => {
  if (value === undefined) return accept(undefined);
  const trimmed = value.trim();
  if (trimmed === '') return accept(null);
  if (trimmed.length > NAME_LIMIT) return refuse('text_too_long', { field });
  return accept(trimmed);
};

const checkedChild = (child: PersonChild, today: string): PeopleResult<PersonChild> => {
  const name = child.name.trim();
  if (name === '') return refuse('text_required', { field: 'children' });
  if (name.length > NAME_LIMIT) return refuse('text_too_long', { field: 'children' });
  if (child.dateOfBirth === undefined || child.dateOfBirth === '') return accept({ name });
  const born = checkedCivilDate(child.dateOfBirth, 'children');
  if (!born.ok) return born;
  if (born.value > today) return refuse('date_of_birth_in_the_future');
  return accept({ name, dateOfBirth: born.value });
};

const checkedChildren = (
  children: readonly PersonChild[] | undefined,
  today: string,
): PeopleResult<readonly PersonChild[] | null | undefined> => {
  if (children === undefined) return accept(undefined);
  if (children.length === 0) return accept(null);
  if (children.length > MOST_CHILDREN) return refuse('children_too_many');
  const checked: PersonChild[] = [];
  for (const child of children) {
    const one = checkedChild(child, today);
    if (!one.ok) return one;
    checked.push(one.value);
  }
  return accept(checked);
};

const checkedMilitary = (value: string | undefined): PeopleResult<string | null | undefined> => {
  if (value === undefined) return accept(undefined);
  if (value === '') return accept(null);
  return isEntityCode(value) ? accept(value) : refuse('code_malformed', { code: value });
};

/** Checks every family fact in a request; `null` in a result means "empty this field". */
export const checkedFamily = (
  request: PersonFamily,
  occurredAt: Date,
): PeopleResult<FamilyChange> => {
  const today = occurredAt.toISOString().slice(0, 10);
  const mother = checkedName(request.motherName, 'motherName');
  if (!mother.ok) return mother;
  const spouse = checkedName(request.spouseName, 'spouseName');
  if (!spouse.ok) return spouse;
  const children = checkedChildren(request.children, today);
  if (!children.ok) return children;
  const military = checkedMilitary(request.militaryServiceCode);
  if (!military.ok) return military;

  const values: Readonly<Record<FamilyField, unknown>> = {
    motherName: mother.value,
    spouseName: spouse.value,
    children: children.value,
    militaryServiceCode: military.value,
  };
  const set = Object.fromEntries(
    FAMILY_FIELDS.filter((key) => values[key] !== undefined && values[key] !== null).map((key) => [
      key,
      values[key],
    ]),
  ) as PersonFamily;
  return accept({ set, cleared: FAMILY_FIELDS.filter((key) => values[key] === null) });
};

/** The family facts of a state, without the cleared ones. */
export const withoutFields = <TState extends PersonFamily>(
  state: TState,
  cleared: readonly FamilyField[],
): TState => {
  const copy = { ...state } as unknown as Partial<Record<string, unknown>>;
  for (const key of cleared) delete copy[key];
  return copy as unknown as TState;
};
